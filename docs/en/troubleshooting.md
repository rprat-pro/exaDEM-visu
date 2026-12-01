---
icon: lucide/life-buoy
---

# Troubleshooting

??? question "The page stays empty / *Aucune série de particules trouvée*"
    The served folder contains no `exadem_<step>.pvtu`, `exadem_<step>.pvtp` / `exacold_<step>.pvtp` or `.dump` file. Pass the run
    directory of the simulation (or its `ParaviewOutputFiles` / `CheckpointFiles` sub-directory).

??? question "Nothing is displayed and the browser console mentions three.js or a module"
    three.js is loaded from the jsDelivr CDN: an Internet connection is needed on first load. Behind a proxy,
    check that `cdn.jsdelivr.net` is reachable.

??? question "Dumps are drawn as spheres"
    No shape file was found or selected. Choose one in *Réglages › Données › Formes (.shp)* or load it with
    *Charger un .shp…*. If only some types are spheres, the shape file does not contain those types (the warning
    lists them): use the `RestartShapeFile.shp` written by the same run.

??? question "An STL driver (`register_stl_mesh`) is not shown"
    - Check that its layer is ticked in *Réglages › Calques*.
    - If it is declared with a `.shp`, exaDEM writes its vertices only: the `.shp` of the same name must be in the
      served folder or in the case directory (serve the run directory, not another one). Otherwise the vertices
      are drawn as plain spheres.
    - A raw `.stl` is drawn in file coordinates: if it looks shifted or wrongly sized, the `.msp` applies a scale,
      a centre or a rotation to it. Use the `<name>_<step>.vtk` output instead.

??? question "Files of another run show up"
    - If `serve.py` was restarted on another folder while the page was open, the page detects it (within 3 s)
      and reloads; the server refuses requests from a page opened on the previous folder.
    - The whole served folder is scanned recursively: serve the folder of **one** run (the one containing
      `ParaviewOutputFiles`), not the case directory holding several runs.

??? question "A shortcut does not work"
    Letter shortcuts act on the typed letter (layout independent), movement keys on the physical key position.
    Keys are ignored while a text field of the settings panel has the focus: click in the view first.

??? question "The display is slow"
    - Reduce the window size, or disable *Arrondi Minkowski* (fewer triangles).
    - Lower *Cache (pas)* if memory is the issue.
    - The status line shows the number of triangles and spheres: sphere impostors are cheap, rounded polyhedra
      cost a few hundred triangles each.
    - Check that the browser uses the GPU (`chrome://gpu`).

??? question "The MP4 export button says WebCodecs is missing"
    Use Chrome or Edge (or a recent Firefox). The free recording (++m++) works in more browsers and produces WebM
    when MP4 is not available. The GIF export (*Format* = *GIF*) works in every browser.

??? question "Particles poke out of a driver wall"
    Drivers such as cylinders are written as polygonal meshes: their flat facets lie slightly inside the true
    surface, so grains touching the wall can show through. This is expected.

??? question "Under WSL, the browser does not open"
    Copy the URL printed by `serve.py` (`http://localhost:8000/`) into the Windows browser; WSL 2 forwards
    localhost automatically.
