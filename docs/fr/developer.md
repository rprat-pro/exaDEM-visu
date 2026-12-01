---
icon: lucide/code
---

# Guide développeur

## Organisation du code

```text
serve.py              serveur local : fichiers statiques + /api/files (liste des données) + /data/<chemin>
web/index.html        page, HUD, écrans d'accueil
web/style.css         style du HUD
web/js/main.js        scène, commandes, timeline, couleurs, visée, réglages, branchement des films
web/js/particles.js   gabarits arrondis, impostors sphériques, shaders, matériau de visée
web/js/worker.js      lecture des VTU / VTP / dumps, ajustement des orientations (Web Worker)
web/js/vtk.js         lecteurs VTK XML et VTK legacy
web/js/shapes.js      lecteur des .shp
web/js/film.js        export MP4 (WebCodecs + mp4-muxer) et GIF (gifenc), enregistrement libre, incrustations
web/js/sources.js     sources de données (serveur / dossier local), détection des séries temporelles
web/js/colormaps.js   palettes et couleurs de catégories
web/js/grid.js        lecture en flux des grilles rectilignes (.vtr / .pvtr, fluide)
web/js/fluid.js       coupes du fluide et flèches de vitesse
```

Il n'y a pas d'étape de build : les modules sont chargés directement par le navigateur, three.js via une import
map.

## Ajouter un format de particules

1. Détecter la série dans `findSeries` (`sources.js`) et l'ajouter aux candidats de particules dans `openSource`
   (`main.js`).
2. Ajouter une tâche au worker (`worker.js`) qui renvoie la structure commune d'une image :

    ```js
    {
      nCells, centers, sizes, cellData: { nom: { data: Float64Array, ncomp } },
      templates: [{ key, verts, faces, r, inst /* px,py,pz,qx,qy,qz,qw,échelle */, cells }],
      spheres: { centers, radii, cells },
      bbox: [min, max],
      // optionnel : time, xform, domainBounds
    }
    ```

3. L'appeler depuis `loadParticles` (`main.js`).

## Débogage

La page expose `window.__exadem` (renderer, image courante, calques, réglages, caméra, `showFrame`,
`selectParticleSeries`, `select`, `startExport`…) pour la console du navigateur et les tests automatiques, et
`?nohelp` masque l'écran d'accueil. Les erreurs de compilation des shaders apparaissent dans
`renderer.info.programs[i].diagnostics`.

## Documentation

La documentation est construite avec [Zensical](https://zensical.org/), en anglais (`docs/en`) et en français
(`docs/fr`) avec les mêmes noms de fichiers, pour que la bascule de langue conserve la page courante. Les images,
scripts et styles communs aux deux langues sont dans `docs/_shared`.

```bash
python3 -m venv .venv-docs
.venv-docs/bin/pip install -r requirements-docs.txt
ZENSICAL=.venv-docs/bin/zensical scripts/docs.sh serve fr   # aperçu en direct (ou : serve en)
ZENSICAL=.venv-docs/bin/zensical scripts/docs.sh build      # site/en, site/fr, site/index.html
```

Le workflow GitHub Actions `.github/workflows/docs.yml` construit le site à chaque push et pull request, et le
déploie sur GitHub Pages lors des pushs sur `main`. Dans les réglages du dépôt, *Pages › Source* doit être sur
*GitHub Actions*.

Pour ajouter une page, l'ajouter au `nav` des **deux** fichiers `zensical.en.toml` et `zensical.fr.toml`.
