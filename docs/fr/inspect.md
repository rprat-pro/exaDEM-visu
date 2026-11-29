---
icon: lucide/crosshair
---

# Inspecter les particules

## Viser

Quand la souris est capturée, la particule sous le viseur est légèrement éclaircie et ses champs s'affichent à côté
du viseur : tous les champs de la cellule (vecteurs avec leur norme, tenseurs avec norme et `tr/3`) et la position
du centre.

## Sélectionner

**Cliquer** sélectionne la particule visée (cliquer dans le vide efface la sélection). La particule sélectionnée
est mise en évidence en magenta et ses champs restent affichés dans le panneau *Sélection*, mis à jour à chaque pas
de temps.

La sélection suit l'`id` de la particule : elle reste sur le même grain quand on change de pas de temps, ou quand
on bascule entre les sources VTU et dump.

<figure markdown="span">
  ![Particule sélectionnée et ses champs](images/selection.png){ width="800" }
  <figcaption>Dodécaèdre sélectionné (magenta) et panneau <em>Sélection</em>.</figcaption>
</figure>

## Suivre un grain

++v++ avec une particule sélectionnée accroche la caméra au grain. À chaque pas de temps, la caméra se déplace
du déplacement du grain, tout en laissant regarder autour et bouger librement. Avec la lecture (++p++), on
voyage avec la particule — par exemple dans la couche en écoulement d'un tambour tournant. ++v++ à nouveau
détache la caméra.

## Se téléporter

++t++ place la caméra devant la particule sélectionnée, dans la direction du regard actuelle.
