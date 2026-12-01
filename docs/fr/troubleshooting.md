---
icon: lucide/life-buoy
---

# Dépannage

??? question "La page reste vide / *Aucune série de particules trouvée*"
    Le dossier servi ne contient aucun fichier `exadem_<pas>.pvtu`, `exadem_<pas>.pvtp` / `exacold_<pas>.pvtp` ou `.dump`. Passer le
    dossier du calcul (ou son sous-dossier `ParaviewOutputFiles` / `CheckpointFiles`).

??? question "Rien ne s'affiche et la console du navigateur parle de three.js ou d'un module"
    three.js est chargé depuis le CDN jsDelivr : il faut une connexion Internet au premier chargement. Derrière un
    proxy, vérifier que `cdn.jsdelivr.net` est accessible.

??? question "Les dumps sont dessinés en sphères"
    Aucun fichier de formes n'a été trouvé ou choisi. En choisir un dans *Réglages › Données › Formes (.shp)* ou
    le charger avec *Charger un .shp…*. Si seuls certains types sont en sphères, le fichier de formes ne contient
    pas ces types (le message les liste) : utiliser le `RestartShapeFile.shp` écrit par le même calcul.

??? question "Un driver STL (`register_stl_mesh`) ne s'affiche pas"
    - Vérifier que son calque est coché dans *Réglages › Calques*.
    - S'il est déclaré avec un `.shp`, exaDEM n'écrit que ses sommets : le `.shp` du même nom doit être dans le
      dossier servi ou dans le dossier du cas (servir le dossier de calcul, pas un autre dossier). Sinon les
      sommets sont dessinés en simples sphères.
    - Un `.stl` brut est affiché dans les coordonnées du fichier : s'il apparaît décalé ou à la mauvaise taille,
      c'est que le `.msp` lui applique une échelle, un centre ou une rotation. Utiliser la sortie
      `<nom>_<pas>.vtk`.

??? question "Des fichiers d'un autre calcul apparaissent"
    - Si `serve.py` a été relancé sur un autre dossier pendant que la page était ouverte, la page le détecte (en
      3 s au plus) et se recharge ; le serveur refuse les requêtes d'une page ouverte sur l'ancien dossier.
    - Tout le dossier servi est parcouru récursivement : servir le dossier **d'un** calcul (celui qui contient
      `ParaviewOutputFiles`), pas le dossier du cas qui contient plusieurs calculs.

??? question "Un raccourci ne marche pas"
    Les raccourcis à lettre agissent sur la lettre tapée (indépendamment de la disposition), les touches de
    déplacement sur la position physique. Les touches sont ignorées quand un champ du panneau de réglages a le
    focus : cliquer d'abord dans la vue.

??? question "L'affichage est lent"
    - Réduire la taille de la fenêtre, ou décocher *Arrondi Minkowski* (moins de triangles).
    - Baisser *Cache (pas)* si c'est la mémoire qui coince.
    - La ligne d'état indique le nombre de triangles et de sphères : les impostors sphériques ne coûtent presque
      rien, un polyèdre arrondi coûte quelques centaines de triangles.
    - Vérifier que le navigateur utilise bien le GPU (`chrome://gpu`).

??? question "Le bouton d'export MP4 indique que WebCodecs manque"
    Utiliser Chrome ou Edge (ou un Firefox récent). L'enregistrement libre (++m++) marche dans plus de navigateurs
    et produit du WebM quand le MP4 n'est pas disponible. L'export GIF (*Format* = *GIF*) marche dans tous les navigateurs.

??? question "Des particules dépassent d'une paroi de driver"
    Les drivers comme les cylindres sont écrits en maillages polygonaux : leurs facettes planes sont légèrement à
    l'intérieur de la vraie surface, donc les grains au contact de la paroi peuvent apparaître à travers. C'est
    normal.

??? question "Sous WSL, le navigateur ne s'ouvre pas"
    Copier l'URL affichée par `serve.py` (`http://localhost:8000/`) dans le navigateur Windows ; WSL 2 redirige
    localhost automatiquement.
