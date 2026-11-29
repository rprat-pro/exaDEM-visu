# exaDEM-visu

Visualiseur « jeu vidéo à la première personne » pour les sorties ParaView d'exaDEM :
on se promène en vol libre au milieu des sphéro-polyèdres, on remonte le temps, on vise un grain pour lire ses champs, et on peut même accrocher la caméra à une particule.

## Lancement

```bash
python3 serve.py ~/build-exaDEM/rotating_drum/PolyhedraRotatingDrumMixteDir/ParaviewOutputFiles
# puis ouvrir http://localhost:8000/
```

Le dossier passé peut être `ParaviewOutputFiles` ou le dossier du calcul qui le contient.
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

- `exadem_<pas>.pvtu` : particules (cellules `VTK_POLYHEDRON`, ascii ou binaire zlib), avec tous les champs par cellule (`velocity`, `stress`, `type`, `id`…).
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
web/js/worker.js    parsing + préparation des données (Web Worker)
web/js/vtk.js       lecteurs VTK XML / legacy
web/js/film.js      export MP4 (WebCodecs + mp4-muxer), enregistrement libre, incrustations
```
