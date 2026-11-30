---
icon: lucide/palette
---

# Visualisation

## Coloration par champ

*Réglages › Couleurs › Champ* liste tous les champs des particules :

| Type de champ | Choix |
|---|---|
| scalaire | la valeur |
| vecteur (3 composantes) | norme `|·|`, `x`, `y`, `z` |
| tenseur (9 composantes, par exemple `stress`) | norme de Frobenius `|·|`, `tr/3` (contrainte moyenne), chaque composante `xx` … `zz` |
| autre | norme et chaque composante |
| *Uniforme* | une seule couleur |

++g++ fait défiler les scalaires et les normes sans ouvrir le panneau.

**Palettes** : *catégories* (couleurs distinctes pour les champs entiers), `viridis`, `plasma`, `inferno`,
`turbo`, `coolwarm`, `grays`. Les champs de type entier (`type`, `group`, `cluster`, `id`) passent automatiquement
en *catégories*.

**Plage** : avec *Échelle auto* cochée, la plage est recalculée à chaque pas de temps. Pour comparer des pas (ou
pour un film), saisir *Min* et *Max* : *Échelle auto* se décoche et l'échelle est figée.

La légende (en bas à gauche) affiche l'échelle de couleurs, ou la couleur de chaque catégorie (jusqu'à
12 valeurs).

<figure markdown="span">
  ![Octaèdres colorés par la norme de la vitesse](images/drum.png){ width="800" }
  <figcaption>Tambour tournant, norme de la vitesse avec la palette turbo ; le calque du cylindre est semi-transparent.</figcaption>
</figure>

## Formes

- *Arrondi Minkowski* : dessine les sphéro-polyèdres arrondis (par défaut). Décoché, les polyèdres nus sont
  dessinés à faces planes.
- *Arêtes (formes non arrondies)* et *Épaisseur arêtes* : arêtes sombres des polygones, sur les formes non
  arrondies.

## Plan de coupe

Pour voir l'intérieur d'un empilement, activer *Coupe* (++k++), choisir l'axe (*Axe de coupe*, axes x / y / z des
données), déplacer le plan avec *Position coupe* et changer le côté conservé avec *Inverser coupe*. Les sphères
sont coupées selon leur centre (sphères entières gardées ou retirées), les polyèdres sont tranchés par le plan.

<figure markdown="span">
  ![Plan de coupe dans un tambour tournant](images/clip.png){ width="800" }
  <figcaption>Moitié du tambour mixte retirée par un plan de coupe selon x : la couche en écoulement est visible en haut.</figcaption>
</figure>

## Calques

Drivers, réseau de contacts, OBB et autres séries sont listés dans *Réglages › Calques*, chacun avec *Visible*,
*Opacité* et *Couleur*. Le réseau de contacts est coloré par la norme de la force normale \(|f_n|\) (normalisée
par son maximum à chaque pas).

Pour les dumps, *Données › Boîte du domaine* trace la boîte de simulation, déformée par la transformation du
domaine quand la boîte est comprimée ou cisaillée.

## Réglages de vue

| Réglage | Usage |
|---|---|
| *Axe vertical* | quel axe des données est « en haut » (la gravité d'exaDEM est en général selon −Z) |
| *Champ de vision* | plus large pour l'immersion, plus étroit pour moins de déformation |
| *Lampe frontale* (++l++) | lumière attachée à la caméra, utile à l'intérieur des empilements |
| *Brouillard* (++f++) | indice de profondeur dans les grands domaines |
| *Grille* | grille au sol sous les particules |
| *Fond* (++b++) | couleur de fond ; ++b++ bascule blanc / sombre (pratique pour les présentations et les articles). Le texte sur la vue, la grille et l'incrustation des films s'adaptent ; le choix est mémorisé par le navigateur |
