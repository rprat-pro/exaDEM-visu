---
icon: lucide/box
---

# exaDEM-visu

<div class="hero" markdown>
<div class="tagline">Promenez-vous <span>dans</span> vos simulations exaDEM.</div>

exaDEM-visu est un visualiseur à la première personne, façon jeu vidéo, pour les sorties
d'[exaDEM](https://github.com/Collab4exaNBody/exaDEM). On vole au milieu d'un empilement granulaire, on avance
dans le temps, on vise un grain pour lire ses champs, on s'accroche à une particule dans un tambour tournant et on
enregistre des films. Tout se passe dans le navigateur, sans rien installer d'autre que Python.
</div>

<figure markdown="span">
  ![Sphères et octaèdres arrondis dans un tambour tournant](images/hero.png){ width="900" }
  <figcaption>Tambour tournant mixte : 54 000 particules (clusters de sphères et octaèdres arrondis), vues depuis la surface libre.</figcaption>
</figure>

<div class="grid cards" markdown>

-   :material-rocket-launch-outline:{ .lg .middle } __Une seule commande__

    ---

    ```bash
    python3 serve.py chemin/du/calcul
    ```

    Puis ouvrir <http://localhost:8000/> et cliquer pour entrer dans la simulation.

    [:octicons-arrow-right-24: Prise en main](install.md)

-   :material-shape-outline:{ .lg .middle } __De vrais sphéro-polyèdres__

    ---

    Les polyèdres sont dessinés avec leur arrondi de Minkowski, les clusters de sphères en sphères parfaites.
    L'orientation est retrouvée exactement à partir des sommets (VTU) ou lue dans le quaternion (dump).

    [:octicons-arrow-right-24: Données lues](data.md)

-   :material-gamepad-variant-outline:{ .lg .middle } __Des commandes de jeu vidéo__

    ---

    Vol en ZQSD / WASD, sprint, pas de temps, viseur pour inspecter, caméra accrochée à un grain, plan de coupe,
    coloration par champ.

    [:octicons-arrow-right-24: Interface et commandes](interface.md)

-   :material-movie-open-outline:{ .lg .middle } __Des films__

    ---

    Export MP4 ou GIF animé image par image sur une plage de pas de temps (rotation de caméra, incrustations), ou
    enregistrement en temps réel de votre vol.

    [:octicons-arrow-right-24: Faire un film](movies.md)

</div>

## Ce que l'appli lit

| Source | Contenu | Remarques |
|---|---|---|
| `exadem_<pas>.pvtu` | particules polyédriques (cellules polyèdres VTK) + tous les champs par cellule | rayon d'arrondi déduit du champ `radius` |
| `exadem_<pas>.pvtp` | simulations de sphères (nuages de points) | une sphère par point, rayon `radius` |
| `*.dump` + `.shp` | dumps binaires exaNBody/exaDEM + fichier de formes | géométrie exacte, temps physique, boîtes déformées |
| autres `<nom>_<pas>.vtp/.pvtp/.vtk` | drivers, réseau de contacts, OBB, interfaces… | affichés en calques activables |

## Quelques images

<div class="grid" markdown>

![Octaèdres dans un tambour tournant colorés par la vitesse](images/drum.png)

![Dodécaèdres arrondis en compression tri-périodique](images/dodeca.png)

![Dump d'une compression de clusters de sphères avec sa boîte déformée](images/dump.png)

![Particule sélectionnée et ses champs](images/selection.png)

</div>
