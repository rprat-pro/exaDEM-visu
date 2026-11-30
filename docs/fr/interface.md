---
icon: lucide/gamepad-2
---

# Interface et commandes

## Disposition de l'écran

| Zone | Contenu |
|---|---|
| en haut à gauche | jeu de données, nombre de particules / triangles / sphères, FPS, position de la caméra (coordonnées des données), facteur de vitesse |
| centre | viseur (souris capturée) et champs de la particule visée |
| à gauche | panneau *Sélection* (particule sélectionnée), légende des couleurs |
| en bas | timeline : bouton lecture / pause, curseur, numéro du pas (et temps physique pour les dumps) |
| à droite | panneau *Réglages*, utilisable quand la souris est libérée (++escape++) |
| en haut au centre | **● REC** clignotant pendant un enregistrement |

## Clavier et souris

Les touches de déplacement suivent la **position physique** sur le clavier (ZQSD en AZERTY = WASD en QWERTY).
Les raccourcis à lettre suivent la **lettre tapée**, quelle que soit la disposition.

| Touche | Action |
|---|---|
| clic | capturer la souris / sélectionner la particule visée |
| ++z++ ++q++ ++s++ ++d++ (AZERTY) · ++w++ ++a++ ++s++ ++d++ (QWERTY) | avancer / gauche / reculer / droite (dans la direction du regard) |
| ++space++ ou ++e++ | monter |
| ++c++ (ou ++a++ en AZERTY, ++q++ en QWERTY) | descendre |
| ++shift++ | sprint (×4) |
| molette, ++1++ … ++9++ | vitesse de déplacement |
| ++arrow-left++ ++arrow-right++ | pas de temps précédent / suivant |
| ++home++ ++end++ | premier / dernier pas de temps |
| ++p++ ou ++enter++ | lecture / pause |
| ++v++ | accrocher la caméra à la particule sélectionnée (mode suivi) |
| ++t++ | se téléporter devant la particule sélectionnée |
| ++g++ | changer de champ coloré |
| ++k++ | plan de coupe |
| ++f++ | brouillard |
| ++l++ | lampe frontale |
| ++b++ | fond blanc / sombre |
| ++m++ | démarrer / arrêter l'enregistrement vidéo libre |
| ++i++ | capture d'écran PNG |
| ++h++ | masquer / afficher l'interface |
| ++r++ | recentrer la vue |
| ++escape++ | libérer la souris |

## Panneau *Réglages*

=== "Données"

    | Réglage | Rôle |
    |---|---|
    | *Particules* | source des particules quand il y en a plusieurs (séries VTU / PVTP, série de dumps) |
    | *Formes (.shp)* | fichier de formes utilisé pour lire les dumps |
    | *Charger un .shp…* | charger un fichier de formes depuis le disque |
    | *Boîte du domaine* | tracer le domaine de simulation (dumps) |

=== "Couleurs"

    | Réglage | Rôle |
    |---|---|
    | *Champ* | champ coloré (et composante / norme) |
    | *Palette* | palette de couleurs ; *catégories* pour les champs entiers |
    | *Échelle auto* | plage automatique, recalculée à chaque pas |
    | *Min* / *Max* | plage fixe (décoche *Échelle auto*) |
    | *Arrondi Minkowski* | dessiner les formes arrondies (Minkowski) |
    | *Arêtes (formes non arrondies)* | arêtes sombres sur les polyèdres non arrondis |
    | *Épaisseur arêtes* | épaisseur des arêtes |

=== "Vue"

    | Réglage | Rôle |
    |---|---|
    | *Axe vertical* | axe « haut » des données (Z par défaut) |
    | *Champ de vision* | angle de vue (degrés) |
    | *Lampe frontale* | lumière attachée à la caméra |
    | *Brouillard* | brouillard de distance |
    | *Grille* | grille au sol |
    | *Fond* | couleur de fond (++b++ : blanc / sombre) |
    | *Coupe*, *Axe de coupe*, *Position coupe*, *Inverser coupe* | plan de coupe |

=== "Temps"

    | Réglage | Rôle |
    |---|---|
    | *Images / s* | vitesse de lecture (pas de temps par seconde) |
    | *Boucle* | lecture en boucle |
    | *Cache (pas)* | nombre de pas de temps gardés en mémoire |

=== "Film"

    Voir [Faire un film](movies.md).

=== "Calques"

    Un sous-dossier par série supplémentaire (drivers, contacts, OBB…) : *Visible*, *Opacité*, *Couleur*.

## Paramètres d'URL

| Paramètre | Effet |
|---|---|
| `?nohelp` | ne pas afficher l'écran d'accueil (bornes de démo, captures automatiques) |
