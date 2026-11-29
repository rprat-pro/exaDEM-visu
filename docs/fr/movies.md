---
icon: lucide/clapperboard
---

# Faire un film

Deux façons, dans *Réglages › Film*.

## Export des pas de temps (MP4 ou GIF)

*🎬 Exporter le film* parcourt une plage de pas de temps et encode chaque image, soit en vidéo **MP4** (H.264),
soit en **GIF animé**. Le rythme est exact : un pas de temps long à charger ne fait pas sauter d'images.

| Réglage | Rôle |
|---|---|
| *Format* | *MP4* (vidéo H.264) ou *GIF* (image animée, qui boucle) |
| *Du pas n°* / *Au pas n°* | indice du premier / dernier pas (dans les deux sens) |
| *Pas de temps / s* | pas de temps affichés par seconde de vidéo |
| *Images / s vidéo* | fréquence de la vidéo (24, 25, 30, 50, 60) |
| *Rotation caméra (°/s)* | rotation automatique autour du centre de la scène |
| *Qualité* | MP4 seulement — débit : *normale*, *haute*, *très haute* |
| *Largeur GIF* | GIF seulement — largeur de l'image (320 à 1024 px, ou *fenêtre*) ; la hauteur suit les proportions de la fenêtre |
| *Incruster pas + légende* | incruster le nom du calcul, le pas de temps et la légende des couleurs |

- Le film part de la caméra courante. Si une particule est suivie (++v++), la caméra l'accompagne pendant tout le
  film.
- Une barre de progression affiche le temps restant ; *Arrêter* interrompt l'export et sauvegarde quand même ce
  qui est déjà encodé.
- Pendant l'export, les touches de pas de temps sont désactivées et la particule visée n'est pas mise en évidence.
- Le fichier est téléchargé sous le nom `exadem_<premier pas>-<dernier pas>.mp4` (ou `.gif`).

!!! tip "Échelle de couleurs fixe"
    Avec *Échelle auto* cochée, la plage de couleurs change à chaque pas. Pour un film, régler *Min* / *Max* pour
    garder la même échelle.

!!! note "GIF ou MP4 ?"
    Un GIF se lit partout (présentations, wikis, issues, messageries) sans lecteur vidéo, et boucle. Mais il n'a
    que 256 couleurs par image (les dégradés de couleurs se voient en paliers) et il est bien plus lourd qu'un
    MP4 de même durée : le garder court et petit (480 à 640 px de large). La fréquence d'un GIF est limitée à
    50 images/s, car les lecteurs ralentissent les animations plus rapides.

!!! warning "Navigateurs"
    L'export MP4 utilise WebCodecs : Chrome ou Edge (un Firefox récent marche aussi). L'export GIF marche dans
    tous les navigateurs. L'encodeur MP4 et l'encodeur GIF sont chargés depuis le CDN à la première utilisation.

## Enregistrement libre

++m++ (ou *⏺ Enregistrement libre*) enregistre en temps réel ce qui s'affiche pendant qu'on vole — en MP4 si le
navigateur le permet, sinon en WebM. Un **● REC** clignote ; ++m++ à nouveau arrête et télécharge le fichier.

## Résolution

La vidéo a la taille de la fenêtre du navigateur. Agrandir la fenêtre ou passer en plein écran (++f11++) avant de
filmer. L'interface (panneaux, légende) ne fait pas partie de la vidéo, à part l'incrustation optionnelle.
