---
icon: lucide/database
---

# Données lues

exaDEM-visu parcourt récursivement le dossier servi et regroupe les fichiers en **séries temporelles** nommées
`<préfixe>_<pas>.<ext>` (par exemple `ParaviewOutputFiles/exadem_0000050000.pvtu`). Une série fournit les
particules ; les autres deviennent des [calques](visualisation.md#calques).

## Sources de particules

Quand plusieurs sources existent (par exemple des sorties VTU *et* des dumps), on choisit dans
*Réglages › Données › Particules*. Le changement conserve le pas de temps le plus proche, la caméra et la
particule sélectionnée.

Choix par défaut : la série VTU `exadem` si elle existe, sinon les dumps.

### Polyèdres : `exadem_<pas>.pvtu`

Écrits par la sortie ParaView d'exaDEM pour les particules polyédriques : une cellule `VTK_POLYHEDRON` par
particule, avec tous les champs par particule en données de cellule (`id`, `type`, `velocity`, `vrot`, `arot`,
`mass`, `radius`, `inertia`, `stress`, `group`…). Les encodages ASCII et binaire (brut ou compressé zlib, en-têtes
`UInt32`/`UInt64`) sont lus.

Le VTU ne contient que les sommets du polyèdre *nu*, pas son arrondi. Le rayon de Minkowski est déduit du champ
`radius` (rayon englobant écrit par exaDEM) :

\[
r_{\text{Minkowski}} = \texttt{radius} - \max_i \lVert \mathbf{v}_i - \mathbf{c} \rVert
\]

où \(\mathbf{c}\) est le centroïde des sommets. C'est exact pour les formes centrées sur ce centroïde (octaèdres,
dodécaèdres, clusters symétriques…), approché sinon.

- Les cellules avec faces sont dessinées en polyèdres convexes arrondis.
- Les cellules **sans faces** (sphères, clusters de sphères comme `alpha3`) sont dessinées avec une sphère par
  sommet.
- Les formes non convexes, ou les fichiers sans champ `radius`, sont dessinés en polyèdres facettés avec arêtes.

### Sphères : `exadem_<pas>.pvtp`

Les simulations de sphères écrivent des nuages de points : un point par particule avec un champ `radius` et des
données par point (`velocity`, `orient`, `id`, `type`, `stress`…). Chaque point est dessiné en sphère de rayon
`radius`.

### Dumps : `*.dump` + fichier de formes `.shp`

Fichiers binaires de reprise écrits par exaNBody/exaDEM (`CheckpointFiles/exadem_<pas>.dump`). Un dump isolé
sans numéro de pas dans son nom (par exemple `regression_test_restart_file.dump`) est aussi accepté ; son pas est
lu dans l'en-tête.

Les dumps contiennent positions, quaternions et homothétie, mais pas les formes : elles viennent du **fichier de
formes**.

- Le fichier de formes est choisi automatiquement, de préférence `CheckpointFiles/RestartShapeFile.shp` (exaDEM
  l'écrit avec toutes les formes, dans l'ordre des types). On peut en choisir un autre dans *Formes (.shp)* ou le
  charger depuis le disque avec *Charger un .shp…*.
- Le champ `type` d'une particule est l'**index de sa forme** dans le fichier `.shp`.
- Sans fichier de formes, les particules sont dessinées en sphères de rayon `radius` — exact pour les simulations
  de sphères. Les types absents du fichier de formes sont aussi dessinés en sphères, et un message les liste.

Ce que le dump apporte par rapport au VTU :

| | VTU | dump + shp |
|---|---|---|
| géométrie | arrondi estimé depuis `radius` | exacte (rayon d'arrondi du `.shp`) |
| orientation | ajustée sur les sommets | lue dans le quaternion |
| temps physique | — | affiché à côté du pas (`t = …`) |
| boîte déformée / périodique | — | boîte du domaine tracée, positions transformées par le `xform` du domaine |
| champs | données de cellule du VTU (`stress`…) | champs du dump (`velocity`, `vrot`, `orient`, `homothety`, `mom`…) |

Les sommets sont calculés exactement comme dans exaDEM :

\[
\mathbf{x}_i = X\,\mathbf{r} + q \otimes (h\,\mathbf{v}_i)
\]

avec \(X\) la transformation du domaine (`xform`), \(\mathbf{r}\) la position stockée (coordonnées de grille),
\(q\) le quaternion d'orientation, \(h\) l'homothétie et \(\mathbf{v}_i\) les sommets de la forme.

!!! info "Mémoire"
    Un dump est chargé en entier dans la mémoire du navigateur. Pas de souci jusqu'à quelques centaines de Mo par
    fichier.

## Calques

Toutes les autres séries du dossier deviennent des calques, avec visibilité, opacité et couleur propres
(*Réglages › Calques*). À chaque pas de particules, un calque affiche sa dernière image dont le pas est inférieur
ou égal au pas courant.

| Série | Format | Par défaut |
|---|---|---|
| `driver_*`, `*cylinder*`, `*wall*`, `*stl*`, `*mesh*` | `.vtk` legacy ASCII, `.vtp` | visible, semi-transparent |
| `contact_network_*` | lignes `.pvtp` | masqué ; coloré par \|fn\| une fois affiché |
| `obb_*`, `interface_*`, autres | lignes et polygones `.pvtp`/`.vtp` | masqué |

!!! note
    Certains fichiers de drivers d'exaDEM sont vides pendant les premiers pas (par exemple le cylindre du tambour
    avant le pas 50000) : le calque n'affiche alors simplement rien.

## Format des fichiers de formes

Pour référence, les fichiers `.shp` sont des fichiers texte faits de blocs :

```text
<
name Octahedron
radius 0.1                      # rayon de Minkowski
nv 6                            # sommets (x y z)
0.231 -0.231 0.0
...
ne 12                           # arêtes (ignorées par le visualiseur)
0 1
...
nf 8                            # faces : k i0 ... ik-1
3 0 1 2
...
>
```
