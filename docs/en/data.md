---
icon: lucide/database
---

# Supported data

exaDEM-visu scans the served folder recursively and groups files into **time series** named
`<prefix>_<step>.<ext>` (for instance `ParaviewOutputFiles/exadem_0000050000.pvtu`). One series provides the
particles; the others become [layers](visualisation.md#layers).

## Particle sources

When several particle sources exist (e.g. VTU outputs *and* dumps), choose one in
*Réglages › Données › Particules*. Switching keeps the closest time step, the camera and the selected particle.

Default choice: the `exadem` VTU series if present, otherwise the dumps.

### Polyhedra: `exadem_<step>.pvtu`

Written by exaDEM's ParaView output for polyhedral particles: one `VTK_POLYHEDRON` cell per particle, with all
per-particle fields as cell data (`id`, `type`, `velocity`, `vrot`, `arot`, `mass`, `radius`, `inertia`,
`stress`, `group`…). ASCII and binary (raw or zlib-compressed, `UInt32`/`UInt64` headers) encodings are read.

The VTU file only contains the vertices of the *core* polyhedron, not its rounding. The Minkowski radius is
deduced from the `radius` field (bounding radius written by exaDEM):

\[
r_{\text{Minkowski}} = \texttt{radius} - \max_i \lVert \mathbf{v}_i - \mathbf{c} \rVert
\]

where \(\mathbf{c}\) is the centroid of the vertices. This is exact for shapes centred on their vertex centroid
(octahedra, dodecahedra, symmetric clusters…), approximate otherwise.

- Cells with faces are drawn as rounded convex polyhedra.
- Cells **without faces** (spheres, sphere clusters such as `alpha3`) are drawn as one sphere per vertex.
- Non-convex shapes, or files without a `radius` field, are drawn as faceted polyhedra with dark edges.

### Spheres: `exadem_<step>.pvtp`, `exacold_<step>.pvtp`

Sphere simulations write point clouds: one point per particle with a `radius` field and point data
(`velocity`, `orient`, `id`, `type`, `stress`…). Each point is drawn as a sphere of radius `radius`.
A `.pvtp` series is taken as particles when its name contains `exadem`, `exacold`, `particle`, `sphere` or
`grain`; the other `.pvtp` series (contact network, OBB, interfaces…) are layers.

### Dumps: `*.dump` + shape file `.shp`

Binary restart files written by exaNBody/exaDEM (`CheckpointFiles/exadem_<step>.dump`). A single dump without
step number in its name (e.g. `regression_test_restart_file.dump`) is also accepted; its step is read from the
header.

Dumps store positions, quaternions and homothety, but not the shapes: they come from the **shape file**.

- The shape file is chosen automatically, preferably `CheckpointFiles/RestartShapeFile.shp` (exaDEM writes it
  with every shape, in type order). Pick another one in *Formes (.shp)* or load one from disk with
  *Charger un .shp…*.
- A particle's `type` field is the **index of its shape** in the `.shp` file.
- Without a shape file, particles are drawn as spheres of radius `radius` — exact for sphere simulations.
  Types missing from the shape file are also drawn as spheres, and a warning lists them.

What the dump gives you compared with VTU:

| | VTU | dump + shp |
|---|---|---|
| geometry | rounding estimated from `radius` | exact (rounding radius from the `.shp`) |
| orientation | fitted from vertices | read from the quaternion |
| physical time | — | shown next to the step (`t = …`) |
| deformed / periodic box | — | domain box drawn, positions transformed by the domain `xform` |
| fields | VTU cell data (`stress`…) | dump fields (`velocity`, `vrot`, `orient`, `homothety`, `mom`…) |

Vertex positions are computed exactly as exaDEM does:

\[
\mathbf{x}_i = X\,\mathbf{r} + q \otimes (h\,\mathbf{v}_i)
\]

with \(X\) the domain transformation (`xform`), \(\mathbf{r}\) the stored (grid) position, \(q\) the
orientation quaternion, \(h\) the homothety and \(\mathbf{v}_i\) the shape vertices.

!!! info "Memory"
    A dump is loaded entirely in the browser memory. This is fine up to a few hundred megabytes per file.

## Layers

Every other series of the folder becomes a layer, with its own visibility, opacity and colour
(*Réglages › Calques*). At each particle step, a layer shows its last frame whose step is lower than or equal to
the current one.

| Series | Format | Default |
|---|---|---|
| drivers and meshes: `driver_*`, and the `<name>_<step>.vtk` exaDEM writes for each `register_stl_mesh` (`box`, `funnel`, `cup`, `punch`…) | legacy ASCII `.vtk` polydata, `.vtp` | visible, semi-transparent |
| `contact_network_*` | `.pvtp` lines | hidden; coloured by \|fn\| when shown |
| `obb_*`, `interface_*` | `.pvtp`/`.vtp` lines and polygons | hidden |
| raw STL meshes (`*.stl`) | binary or ASCII STL | visible, unless an output series has the same name |

### STL meshes

exaDEM writes every mesh driver (`register_stl_mesh`) as `<name>_<step>.vtk` in `ParaviewOutputFiles`, already
scaled, rotated and moved: this is what the viewer shows by default.

- **Drivers declared with a `.shp`** (e.g. a punch or a support made of one segment) are written as their
  vertices only, without faces or edges. The viewer then looks for the `.shp` of the same name (`punch.shp` for
  `punch_<step>.vtk`) and draws the edges as tubes, the vertices as spheres and the faces, with the Minkowski
  radius of the `.shp` (adjustable: *Rayon Minkowski* in the layer). Without the `.shp`, only the vertices are
  drawn, as spheres.
- **Raw `.stl` files** are read too (binary or ASCII), as static layers, or as a time series when named
  `<name>_<step>.stl`. `serve.py` also serves the `.stl` and `.shp` files of the **case directory** (the parent of
  the run directory, where the `.msp` is), shown as *<name>.stl (dossier du cas)* — only those referenced by the
  `.msp` of this run (the one whose `io_config › dir_name` is the served directory, and the `.msp` it includes):
  meshes of the other configurations of the same case are not offered.
- *Réglages › Calques › Ajouter un .stl…*, or dropping `.stl` files on the view, adds STL files from the disk.

!!! warning "Raw STL = file coordinates"
    A raw `.stl` is drawn as it is in the file: the `scale`, `state` (centre, quaternion) and motion of the `.msp`
    are not applied. For a driver as simulated, use the `<name>_<step>.vtk` output. That is why a raw `.stl` is
    hidden by default when such an output exists.

!!! note
    Some exaDEM driver files are empty for the first steps (e.g. the rotating drum cylinder before step 50000):
    the layer then simply shows nothing.

## Fluid (exaCoLD / hippoLBM)

With exaCoLD (DEM + lattice Boltzmann coupling), the fluid is written by hippoLBM in `ParaviewOutput/` as
`hippoLBM_<step>.pvtr` (VTK rectilinear grids, one `.vtr` per MPI piece) with the point fields `P` (pressure),
`U` (velocity) and `OBST`. Serve the run directory (or `ParaviewOutput` itself, the parent is then served): the
fluid appears in *Réglages › Fluide* and follows the particle time steps (last fluid frame at or before the
current step).

These files are **big**: about 40 bytes per node in ASCII, i.e. 160 MB per step for 161×65×337 nodes. The viewer
never draws millions of nodes one by one:

- **Streaming read** in a Web Worker: numbers are parsed while the file downloads (≈ 1 s for 160 MB), the ghost
  layers are dropped. Only 3 fluid frames are kept in memory, and the next one is prefetched.
- **Subsampling above a budget**: *Nœuds max (lecture)* (8 million by default). Above it, only one node out of
  2, 3… per direction is kept while reading (*Grille lue* shows the result).
- **Slices**: *Coupe X / Y / Z* with their *Position*, coloured by the chosen field (*Champ*: `|U|`, `U x/y/z`,
  `P`…), *Palette*, *Échelle auto* or *Min*/*Max*, *Opacité*. By default, one slice across the thinnest direction
  of the domain. Obstacle nodes (`OBST ≠ −1`) are transparent (*Masquer obstacles*).
- **Whole domain** (*Volume (tout le domaine)*): volume rendering of the same field and colours. The field is
  packed into an 8-bit 3D texture (3.5 MB for 3.5 M nodes) and drawn as a stack of semi-transparent planes, so the
  particles and drivers hide it correctly. Values below *Seuil du volume* (fraction of the colour range) are
  transparent, so that only the active zones show (jets, wakes…); *Densité du volume* sets the opacity
  (1 − e<sup>−density</sup> through the thinnest dimension of the domain for the top of the range). Slices and
  volume can be combined.
- **Velocity arrows** on the slices, subsampled to *Nombre de flèches*, length proportional to \|U\|
  (*Taille des flèches*, *Couleur des flèches*).

The fluid colour legend is shown above the particle one.

!!! tip "Playing"
    Each new fluid frame takes about a second to read: playback waits for it. Lower *Nœuds max* does not speed up
    the read (the whole file is still parsed) but reduces memory and drawing.

## Shape file format

For reference, `.shp` files are text files made of blocks:

```text
<
name Octahedron
radius 0.1                      # Minkowski radius
nv 6                            # vertices (x y z)
0.231 -0.231 0.0
...
ne 12                           # edges (ignored by the viewer)
0 1
...
nf 8                            # faces: k i0 ... ik-1
3 0 1 2
...
>
```
