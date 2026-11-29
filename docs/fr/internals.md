---
icon: lucide/cpu
---

# Fonctionnement

exaDEM-visu est une application web statique (three.js, modules ES, sans étape de build) servie par un petit
serveur Python. Le travail lourd (lecture des fichiers, décompression, préparation de la géométrie) tourne dans
des Web Workers, pour que la vue reste fluide pendant le chargement des pas de temps suivants.

```mermaid
flowchart LR
  S[serve.py<br/>fichiers statiques + liste des fichiers] -->|fetch| W1[Web Workers<br/>lecture VTU / VTP / dump<br/>ajustement des orientations]
  W1 -->|tableaux typés| M[thread principal<br/>gabarits, instanciation,<br/>couleurs, visée]
  M --> G[GPU<br/>maillages instanciés<br/>impostors sphériques]
```

## Lecture

- **VTK XML** (`.vtu`, `.vtp`) : les tableaux de données sont repérés par un parcours des balises, décodés depuis
  l'ASCII ou le base64, puis décompressés avec le `DecompressionStream` natif du navigateur (zlib). Les entiers
  64 bits sont convertis en flottants. Les fichiers parallèles (`.pvtu`, `.pvtp`) sont résolus en leurs morceaux,
  qui sont fusionnés.
- **VTK legacy** (`.vtk`, polydata ASCII) : points, polygones, lignes et bandes.
- **Dumps** : voir [la référence du format](#reference-du-format-dump) plus bas.

Les images sont mises en cache (LRU, *Cache (pas)* dans les réglages) et les deux pas de temps suivants sont
préchargés.

## Rendu des sphéro-polyèdres

Un sphéro-polyèdre est la somme de Minkowski d'un polyèdre et d'une sphère de rayon \(r\). Dessiner chaque
particule comme un maillage indépendant serait bien trop lourd : les particules d'une même forme partagent donc
un **gabarit**.

1. **Gabarit.** Pour chaque forme, un maillage arrondi est construit une seule fois : l'enveloppe convexe des
   points \(\mathbf{v}_i + r\,\mathbf{d}\), où \(\mathbf{d}\) parcourt les normales des faces, des arcs entre les
   normales de faces voisines (arêtes) et les directions de sphère pour lesquelles \(\mathbf{v}_i\) est un sommet
   d'appui (coins). La normale en chaque point de l'enveloppe vaut exactement \(\mathbf{d}\) : faces planes,
   arêtes cylindriques, coins sphériques.
2. **Instances.** Chaque particule est une instance du gabarit avec une position, une rotation et une échelle,
   dessinée par un seul `InstancedMesh` par forme.
3. **Orientation depuis le VTU.** Le VTU ne donne que les positions des sommets. La rotation qui envoie les sommets
   du gabarit sur ceux de la particule est retrouvée par la méthode des quaternions de Horn (plus grand vecteur
   propre d'une matrice symétrique 4×4, calculé par itérations de Jacobi). Le résidu est d'environ \(10^{-11}\) sur
   les sorties exaDEM : l'ajustement est exact.
4. **Orientation depuis les dumps.** Lue directement dans le quaternion `orient` ; le gabarit est la forme du
   fichier `.shp`.

Les **sphères** (et clusters de sphères) sont dessinées en **impostors** : un carré face à l'écran par sphère, dont
le fragment shader intersecte le rayon de vue avec la sphère, calcule la normale exacte et écrit la bonne
profondeur. Les sphères sont parfaitement rondes et ne coûtent presque rien, même par centaines de milliers.

## Visée

Dix fois par seconde, la scène est rendue dans une cible de 1×1 pixel sous le viseur, avec un shader qui encode
l'indice de la particule en couleur. Lire ce pixel donne la particule visée, sans lancer de rayon côté CPU.

## Couleurs

À chaque pas de temps, une couleur par particule est calculée à partir du champ et de la palette choisis, puis
écrite dans les tampons de couleur par instance (maillages instanciés et impostors).

## Référence du format dump

Les dumps exaNBody (`SimDumpHeader`, version 1.x) sont organisés ainsi (petit-boutiste) :

| Décalage | Type | Contenu |
|---|---|---|
| 0 | `u64` | version (1003 pour la v1.3) |
| 8 | `u32` | nombre de champs |
| 16 | `u64` | taille d'un tuple |
| 24 | `u64[128]` | taille en octets de chaque champ |
| 1048 | `char[128][32]` | noms des champs (`rx`, `ry`, `rz`, `vx`…, `orient`, `homothety`, `type`, `id`…) |
| 5144 | `u64`, `u64`, `f64` | nombre de particules, pas de temps, temps physique |
| 5168 | `Domain` | bornes (6 × `f64`), dimensions de la grille, taille de cellule, `xform` (3×3 `f64`, à +80)… |
| S − 40 | 5 × `u64` | décalage de l'en-tête optionnel (= S, la taille de l'en-tête), décalage de la table des blocs, décalage des données, taille de l'en-tête optionnel, nombre de blocs |

Viennent ensuite une **table des blocs** d'entrées `{ offset: u64, size: u32, n: i32 }`, puis les blocs. Chaque bloc
contient `|n|` particules rangées en structure de tableaux (un tableau par champ, chacun complété à 8 octets),
compressées en zlib par `compress2` — ou stockées brutes quand la compression ne réduit pas la taille. Quand
`n < 0`, des données optionnelles par cellule (interactions) suivent les tableaux, et `size` est alors la taille
*brute* (la taille compressée est la distance au bloc suivant).
