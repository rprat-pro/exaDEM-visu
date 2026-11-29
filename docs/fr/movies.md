---
icon: lucide/clapperboard
---

# Faire un film

Deux façons, dans *Réglages › Film*.

## Export MP4 des pas de temps

*🎬 Exporter le film (MP4)* parcourt une plage de pas de temps et encode chaque image en H.264. Le rythme est
exact : un pas de temps long à charger ne fait pas sauter d'images.

| Réglage | Rôle |
|---|---|
| *Du pas n°* / *Au pas n°* | indice du premier / dernier pas (dans les deux sens) |
| *Pas de temps / s* | pas de temps affichés par seconde de vidéo |
| *Images / s vidéo* | fréquence de la vidéo (24, 25, 30, 50, 60) |
| *Rotation caméra (°/s)* | rotation automatique autour du centre de la scène |
| *Qualité* | débit : *normale*, *haute*, *très haute* |
| *Incruster pas + légende* | incruster le nom du calcul, le pas de temps et la légende des couleurs |

- Le film part de la caméra courante. Si une particule est suivie (++v++), la caméra l'accompagne pendant tout le
  film.
- Une barre de progression affiche le temps restant ; *Arrêter* interrompt l'export et sauvegarde quand même ce
  qui est déjà encodé.
- Pendant l'export, les touches de pas de temps sont désactivées et la particule visée n'est pas mise en évidence.
- Le fichier est téléchargé sous le nom `exadem_<premier pas>-<dernier pas>.mp4`.

!!! tip "Échelle de couleurs fixe"
    Avec *Échelle auto* cochée, la plage de couleurs change à chaque pas. Pour un film, régler *Min* / *Max* pour
    garder la même échelle.

!!! warning "Navigateurs"
    L'export utilise WebCodecs : Chrome ou Edge (un Firefox récent marche aussi). L'encodeur MP4 est chargé depuis
    le CDN à la première utilisation.

## Enregistrement libre

++m++ (ou *⏺ Enregistrement libre*) enregistre en temps réel ce qui s'affiche pendant qu'on vole — en MP4 si le
navigateur le permet, sinon en WebM. Un **● REC** clignote ; ++m++ à nouveau arrête et télécharge le fichier.

## Résolution

La vidéo a la taille de la fenêtre du navigateur. Agrandir la fenêtre ou passer en plein écran (++f11++) avant de
filmer. L'interface (panneaux, légende) ne fait pas partie de la vidéo, à part l'incrustation optionnelle.
