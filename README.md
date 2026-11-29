# exaDEM-visu

Visualiseur « jeu vidéo à la première personne » pour les sorties ParaView d'exaDEM :
on se promène en vol libre au milieu des sphéro-polyèdres, on remonte le temps, on vise un grain pour lire ses champs, et on peut même accrocher la caméra à une particule.

📖 **Documentation** (français / English) : <https://rprat-pro.github.io/exaDEM-visu/>

## Lancement  

```bash
python3 serve.py ~/build-exaDEM/rotating_drum/PolyhedraRotatingDrumMixteDir/ParaviewOutputFiles
# puis ouvrir http://localhost:8000/
```

Le plus simple est de passer le **dossier du calcul** : si on donne `ParaviewOutputFiles` ou `CheckpointFiles`, le serveur sert automatiquement le dossier parent, pour avoir à la fois les sorties ParaView, les `.dump` et le `.shp`.
Sans argument, la page propose de choisir un dossier dans le navigateur (ou de le glisser-déposer).

Prérequis : Python 3 et un navigateur récent (Chrome/Edge/Firefox) avec WebGL2. three.js est chargé depuis jsDelivr (connexion Internet nécessaire au premier chargement).

## Commandes

| Touche | Action |
|---|---|
| clic | entrer dans la simulation (capture de la souris) / sélectionner la particule visée |
| `Z Q S D` (azerty) ou `W A S D` (qwerty) | se déplacer |
| `Espace` / `E` · `C` / `A` (azerty) | monter · descendre |
| `Maj` | sprint |
| molette, `1`…`9` | vitesse de déplacement |
| `←` `→`, `Début` `Fin` | pas de temps précédent / suivant, premier / dernier |
| `P` ou `Entrée` | lecture / pause |
| `V` | caméra attachée à la particule sélectionnée (suit son déplacement) |
| `T` | se téléporter devant la particule sélectionnée |
| `G` | changer le champ coloré |
| `K` | plan de coupe (réglable dans le panneau) |
| `F` · `L` | brouillard · lampe frontale |
| `I` | capture d'écran PNG |
| `M` | démarrer / arrêter l'enregistrement vidéo libre |
| `H` | masquer l'interface |
| `R` | recentrer la vue |
| `Échap` | libérer la souris (accès au panneau de réglages) |

## Faire un film

Deux façons, dans le panneau de réglages, dossier **Film** :

- **🎬 Exporter le film (MP4)** : parcourt les pas de temps choisis (du n° … au n° …) et encode une vidéo H.264, image par image. Le rythme est exact quel que soit le temps de chargement des fichiers. Réglages disponibles :
  - pas de temps par seconde de vidéo ;
  - images par seconde de la vidéo (24 à 60) ;
  - rotation automatique de la caméra autour de la scène (°/s) ;
  - qualité ;
  - incrustation du nom du calcul, du pas et de la légende des couleurs.

  La vue de départ est celle de la caméra courante. Si une particule est suivie (`V`), la caméra l'accompagne pendant tout le film. Une barre de progression permet d'arrêter l'export, et le début déjà encodé est quand même sauvegardé.
  Pour une échelle de couleurs fixe sur tout le film, décocher « Échelle auto » et régler Min/Max.
  Nécessite WebCodecs (Chrome / Edge ; Firefox récent).
- **⏺ Enregistrement libre** (touche `M`) : enregistre en temps réel ce qui s'affiche pendant que tu voles (MP4 si le navigateur le permet, sinon WebM). `M` à nouveau pour arrêter et télécharger.

La résolution de la vidéo est celle de la fenêtre : agrandir ou passer le navigateur en plein écran (`F11`) avant de filmer.

## Ce qui est lu

Sources de particules (choix dans Réglages › **Données › Particules** quand il y en a plusieurs) :

- `exadem_<pas>.pvtu` : polyèdres (cellules `VTK_POLYHEDRON`, ascii ou binaire zlib), avec tous les champs par cellule (`velocity`, `stress`, `type`, `id`…).
- `exadem_<pas>.pvtp` : simulations de sphères (nuage de points + champ `radius`).
- `*.dump` : fichiers binaires exaNBody/exaDEM (`CheckpointFiles/exadem_<pas>.dump`, ou un fichier de reprise isolé), **avec le fichier de formes `.shp`**.
  - Le `.shp` est choisi automatiquement (de préférence `CheckpointFiles/RestartShapeFile.shp`, qu'exaDEM écrit avec toutes les formes dans l'ordre des types). On peut en choisir un autre dans la liste, ou le charger depuis le disque (« Charger un .shp… »).
  - Le champ `type` d'une particule = index de la forme dans le `.shp`. Position physique = `xform · r` (boîtes déformées gérées), sommets = position + q·(h·v), rayon de Minkowski = celui du `.shp`. Le rendu est donc exact, sans estimation.
  - Sans `.shp`, les particules sont dessinées en sphères de rayon `radius` (exact pour les simulations de sphères).
  - Le temps physique est affiché à côté du pas, et la boîte du domaine (éventuellement déformée) est tracée.
  - Les champs du dump sont proposés à la coloration (`vx,vy,vz` → `velocity`, `orient`, `vrot`, `homothety`, `type`, `id`…).

Autres fichiers :

- Les autres séries `<nom>_<pas>.(pvtp|vtp|vtu|vtk)` deviennent des calques activables : drivers (`.vtk` ASCII), réseau de contacts (coloré par |fn|), OBB, interfaces…

## Rendu des sphéro-polyèdres

Le VTU d'exaDEM ne contient que les sommets du polyèdre « nu ». Le rayon de Minkowski est déduit du champ `radius` :
`r = radius − max |sommet − centre|` (exact pour les formes centrées).

- **Polyèdres convexes** : un gabarit arrondi par forme (enveloppe convexe des sommets dilatés, avec normales exactes), instancié pour chaque particule. La rotation est retrouvée par ajustement de Horn/Kabsch sur les sommets (résidu ~1e-11).
- **Sphères et clusters de sphères** (formes sans faces) : une sphère par sommet, rendue par lancer de rayon dans le shader (sphères parfaites, coût négligeable).
- Formes non convexes ou sans champ `radius` : polyèdre facetté, avec arêtes dessinées.

## Structure

```
serve.py            serveur local (fichiers statiques + liste des fichiers VTK)
web/index.html      page, HUD
web/js/main.js      scène, contrôles FPS, timeline, coloration, visée
web/js/particles.js gabarits arrondis, impostors sphériques, shaders, picking
web/js/worker.js    parsing VTU/VTP/dump + préparation des données (Web Worker)
web/js/vtk.js       lecteurs VTK XML / legacy
web/js/shapes.js    lecteur des fichiers de formes .shp
web/js/film.js      export MP4 (WebCodecs + mp4-muxer), enregistrement libre, incrustations
```

## Documentation

Sources dans [docs/](docs/) (Zensical, `docs/fr` et `docs/en` avec les mêmes noms de fichiers ; ressources communes dans `docs/_shared`). Le site est construit et déployé sur GitHub Pages par la CI ([.github/workflows/docs.yml](.github/workflows/docs.yml)).

```bash
python3 -m venv .venv-docs && .venv-docs/bin/pip install -r requirements-docs.txt
ZENSICAL=.venv-docs/bin/zensical scripts/docs.sh serve fr   # aperçu en direct
ZENSICAL=.venv-docs/bin/zensical scripts/docs.sh build      # construit site/
```
