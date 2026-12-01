# exaDEM-visu

First-person, video-game-like viewer for exaDEM outputs:
fly freely through spheropolyhedra, move back and forth in time, aim at a grain to read its fields, and even attach the camera to a particle.

📖 **Documentation** (English / français): <https://rprat-pro.github.io/exaDEM-visu/>

## Launch

```bash
python3 serve.py ~/build-exaDEM/rotating_drum/PolyhedraRotatingDrumMixteDir
# then open http://localhost:8000/
```

The simplest is to pass the **run directory**: if you give `ParaviewOutputFiles` or `CheckpointFiles`, the server automatically serves the parent directory, so that ParaView outputs, `.dump` files and the `.shp` file are all available.
Without an argument, the page lets you pick a folder in the browser (or drag and drop it).

Requirements: Python 3 and a recent browser (Chrome/Edge/Firefox) with WebGL2. three.js is loaded from jsDelivr (Internet connection needed on first load).

The application interface is in French; the [documentation](https://rprat-pro.github.io/exaDEM-visu/) gives the English meaning of every label.

## Controls

| Key | Action |
|---|---|
| click | enter the simulation (mouse capture) / select the aimed particle |
| `W A S D` (QWERTY) or `Z Q S D` (AZERTY) | move |
| `Space` / `E` · `C` / `Q` (QWERTY), `A` (AZERTY) | up · down |
| `Shift` | sprint |
| mouse wheel, `1`…`9` | movement speed |
| `←` `→`, `Home` `End` | previous / next time step, first / last |
| `P` or `Enter` | play / pause |
| `V` | attach the camera to the selected particle (follows its motion) |
| `T` | teleport in front of the selected particle |
| `G` | change the coloured field |
| `K` | clipping plane (adjustable in the panel) |
| `F` · `L` | fog · headlamp |
| `B` | white / dark background (any colour in *Vue › Fond*) |
| `I` | PNG screenshot |
| `M` | start / stop free video recording |
| `H` | hide the interface |
| `R` | reset the view |
| `Esc` | release the mouse (access to the settings panel) |

## Making a movie

Two ways, in the settings panel, **Film** folder:

- **🎬 Exporter le film** (export the movie): walks through the chosen time steps (from n° … to n° …) and encodes them frame by frame, as an **MP4** (H.264) video or an **animated GIF** (*Format*). The timing is exact whatever the file loading time. Available settings:
  - time steps per second of video;
  - video frame rate (24 to 60);
  - automatic camera orbit around the scene (°/s);
  - quality (MP4) or image width (GIF, 320–1024 px or window size);
  - overlay of the run name, the time step and the colour legend.

  The movie starts from the current camera. If a particle is followed (`V`), the camera follows it during the whole movie. A progress bar lets you stop the export, and the part already encoded is still saved.
  For a fixed colour scale over the whole movie, uncheck *Échelle auto* (automatic range) and set Min/Max.
  MP4 requires WebCodecs (Chrome / Edge; recent Firefox); GIF works in every browser. A GIF has 256 colours per frame and is much heavier than an MP4: keep it short and small.
- **⏺ Enregistrement libre** (free recording, key `M`): records in real time what is displayed while you fly (MP4 when the browser supports it, WebM otherwise). Press `M` again to stop and download.

The video has the size of the window: maximise the browser or go full screen (`F11`) before recording.

## What is read

Particle sources (choose in *Réglages › Données › Particules* — Settings › Data › Particles — when there are several):

- `exadem_<step>.pvtu`: polyhedra (`VTK_POLYHEDRON` cells, ASCII or zlib binary), with all cell fields (`velocity`, `stress`, `type`, `id`…).
- `exadem_<step>.pvtp`, `exacold_<step>.pvtp`: sphere simulations (point cloud + `radius` field).
- `*.dump`: exaNBody/exaDEM binary files (`CheckpointFiles/exadem_<step>.dump`, or a single restart file), **with the `.shp` shape file**.
  - The `.shp` is chosen automatically (preferably `CheckpointFiles/RestartShapeFile.shp`, which exaDEM writes with every shape in type order). Another one can be picked in the list, or loaded from disk (*Charger un .shp…*).
  - A particle's `type` field = index of the shape in the `.shp`. Physical position = `xform · r` (deformed boxes supported), vertices = position + q·(h·v), Minkowski radius = the one of the `.shp`. The rendering is therefore exact, with no estimation.
  - Without a `.shp`, particles are drawn as spheres of radius `radius` (exact for sphere simulations).
  - The physical time is shown next to the step, and the (possibly deformed) domain box is drawn.
  - Dump fields are offered for colouring (`vx,vy,vz` → `velocity`, `orient`, `vrot`, `homothety`, `type`, `id`…).

Fluid (exaCoLD / hippoLBM): `ParaviewOutput/hippoLBM_<step>.pvtr` rectilinear grids (`P`, `U`, `OBST`), shown in *Réglages › Fluide*. These files are big (~160 MB per step): they are streamed in a worker, subsampled above a node budget, and drawn as coloured slices (X/Y/Z) with velocity arrows and/or as a volume rendering of the whole domain (8-bit 3D texture, with a threshold to show only the active zones).

Other files:

- The other `<name>_<step>.(pvtp|vtp|vtu|vtk)` series become toggleable layers: drivers and STL meshes (ASCII `.vtk`), contact network (coloured by |fn|), OBB, interfaces…
- Mesh drivers declared with a `.shp` are written by exaDEM as vertices only: the viewer takes edges, faces and Minkowski radius from the `.shp` of the same name (e.g. `punch.shp` for `punch_<step>.vtk`).
- Raw `.stl` files (binary or ASCII) are read as layers too, drawn in file coordinates (the `.msp` scale/state/motion is not applied). `serve.py` also serves the `.stl`/`.shp` of the case directory (parent of the run directory) that the run's `.msp` references (the one whose `dir_name` is the run directory); more STL files can be added from disk (*Calques › Ajouter un .stl…* or drag and drop).

## Rendering spheropolyhedra

exaDEM's VTU only contains the vertices of the "bare" polyhedron. The Minkowski radius is deduced from the `radius` field:
`r = radius − max |vertex − centre|` (exact for centred shapes).

- **Convex polyhedra**: one rounded template per shape (convex hull of the dilated vertices, with exact normals), instanced for every particle. The rotation is recovered by a Horn/Kabsch fit on the vertices (residual ~1e-11).
- **Spheres and sphere clusters** (shapes without faces): one sphere per vertex, ray-cast in the shader (perfect spheres, negligible cost).
- Non-convex shapes or no `radius` field: faceted polyhedron, with edges drawn.

## Structure

```
serve.py              local server (static files + list of data files)
web/index.html        page, HUD
web/js/main.js        scene, FPS controls, timeline, colouring, aiming
web/js/particles.js   rounded templates, sphere impostors, shaders, picking
web/js/worker.js      VTU/VTP/dump parsing + data preparation (Web Worker)
web/js/vtk.js         XML / legacy VTK readers
web/js/shapes.js      .shp shape file reader
web/js/film.js        MP4 (WebCodecs + mp4-muxer) and GIF (gifenc) export, free recording, overlays
web/js/sources.js     data sources (server / local folder), time series detection
web/js/colormaps.js   colormaps and categorical colours
web/js/grid.js        streaming reader of rectilinear grids (.vtr / .pvtr, fluid)
web/js/fluid.js       fluid slices and velocity arrows
```

## Documentation

Sources in [docs/](docs/) (Zensical, `docs/en` and `docs/fr` with the same file names; shared assets in `docs/_shared`). The site is built and deployed to GitHub Pages by the CI ([.github/workflows/docs.yml](.github/workflows/docs.yml)).

```bash
python3 -m venv .venv-docs && .venv-docs/bin/pip install -r requirements-docs.txt
ZENSICAL=.venv-docs/bin/zensical scripts/docs.sh serve en   # live preview
ZENSICAL=.venv-docs/bin/zensical scripts/docs.sh build      # builds site/
```
