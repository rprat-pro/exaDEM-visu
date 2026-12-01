---
icon: lucide/code
---

# Developer guide

## Code structure

```text
serve.py              local server: static files + /api/files (list of data files) + /data/<path>
web/index.html        page, HUD, overlays
web/style.css         HUD style
web/js/main.js        scene, controls, timeline, colours, picking, settings, movies glue
web/js/particles.js   rounded templates, sphere impostors, shaders, picking material
web/js/worker.js      parsing of VTU / VTP / dumps, orientation fitting (Web Worker)
web/js/vtk.js         XML VTK and legacy VTK readers
web/js/shapes.js      .shp reader
web/js/film.js        MP4 (WebCodecs + mp4-muxer) and GIF (gifenc) export, free recording, overlays
web/js/sources.js     data sources (server / local folder), time series detection
web/js/colormaps.js   colormaps and categorical colours
web/js/grid.js        streaming reader of rectilinear grids (.vtr / .pvtr, fluid)
web/js/fluid.js       fluid slices and velocity arrows
```

There is no build step: modules are loaded directly by the browser, three.js through an import map.

## Adding a particle format

1. Detect the series in `findSeries` (`sources.js`) and add it to the particle candidates in `openSource`
   (`main.js`).
2. Add a worker job (`worker.js`) returning the common frame structure:

    ```js
    {
      nCells, centers, sizes, cellData: { name: { data: Float64Array, ncomp } },
      templates: [{ key, verts, faces, r, inst /* px,py,pz,qx,qy,qz,qw,scale */, cells }],
      spheres: { centers, radii, cells },
      bbox: [min, max],
      // optional: time, xform, domainBounds
    }
    ```

3. Call it from `loadParticles` (`main.js`).

## Debugging

The page exposes `window.__exadem` (renderer, current frame, layers, settings, camera, `showFrame`,
`selectParticleSeries`, `select`, `startExport`…) for the browser console and automated tests, and `?nohelp`
hides the start overlay. Shader compilation errors appear in `renderer.info.programs[i].diagnostics`.

## Documentation

The documentation is built with [Zensical](https://zensical.org/), in English (`docs/en`) and French
(`docs/fr`) with the same file names, so that the language switch keeps the current page. Images, scripts and
styles shared by both languages live in `docs/_shared`.

```bash
python3 -m venv .venv-docs
.venv-docs/bin/pip install -r requirements-docs.txt
ZENSICAL=.venv-docs/bin/zensical scripts/docs.sh serve en   # live preview (or: serve fr)
ZENSICAL=.venv-docs/bin/zensical scripts/docs.sh build      # site/en, site/fr, site/index.html
```

The GitHub Actions workflow `.github/workflows/docs.yml` builds the site on every push and pull request, and
deploys it to GitHub Pages on pushes to `main`. In the repository settings, *Pages › Source* must be set to
*GitHub Actions*.

When adding a page, add it to the `nav` of **both** `zensical.en.toml` and `zensical.fr.toml`.
