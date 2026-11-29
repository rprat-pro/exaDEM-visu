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

### Spheres: `exadem_<step>.pvtp`

Sphere simulations write point clouds: one point per particle with a `radius` field and point data
(`velocity`, `orient`, `id`, `type`, `stress`…). Each point is drawn as a sphere of radius `radius`.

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
| `driver_*`, `*cylinder*`, `*wall*`, `*stl*`, `*mesh*` | legacy ASCII `.vtk` polydata, `.vtp` | visible, semi-transparent |
| `contact_network_*` | `.pvtp` lines | hidden; coloured by \|fn\| when shown |
| `obb_*`, `interface_*`, others | `.pvtp`/`.vtp` lines and polygons | hidden |

!!! note
    Some exaDEM driver files are empty for the first steps (e.g. the rotating drum cylinder before step 50000):
    the layer then simply shows nothing.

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
