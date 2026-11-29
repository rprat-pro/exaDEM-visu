---
icon: lucide/cpu
---

# How it works

exaDEM-visu is a static web application (three.js, plain ES modules, no build step) served by a small Python
server. Heavy work (file parsing, decompression, geometry preparation) runs in Web Workers so that the view stays
fluid while the next time steps are loading.

```mermaid
flowchart LR
  S[serve.py<br/>static files + file list] -->|fetch| W1[Web Workers<br/>parse VTU / VTP / dump<br/>fit orientations]
  W1 -->|typed arrays| M[main thread<br/>templates, instancing,<br/>colours, picking]
  M --> G[GPU<br/>instanced meshes<br/>sphere impostors]
```

## Reading

- **XML VTK** (`.vtu`, `.vtp`): data arrays are located with a streaming tag scanner, decoded from ASCII or
  base64, and decompressed with the browser's native `DecompressionStream` (zlib). 64-bit integers are converted
  to doubles. Parallel files (`.pvtu`, `.pvtp`) are resolved to their pieces, which are merged.
- **Legacy VTK** (`.vtk`, ASCII polydata): points, polygons, lines and strips.
- **Dumps**: see [the format reference](#dump-format-reference) below.

Frames are cached (LRU, *Cache (pas)* in the settings) and the next two time steps are prefetched.

## Rendering spheropolyhedra

A spheropolyhedron is the Minkowski sum of a polyhedron and a sphere of radius \(r\). Drawing each particle as an
individual mesh would be far too heavy, so particles of the same shape share one **template**:

1. **Template.** For each shape, a rounded mesh is built once: the convex hull of the points
   \(\mathbf{v}_i + r\,\mathbf{d}\), where \(\mathbf{d}\) runs over the face normals, arcs between adjacent face
   normals (edges) and sphere directions for which \(\mathbf{v}_i\) is a support vertex (corners). The normal at
   each hull point is exactly \(\mathbf{d}\), which gives flat faces, cylindrical edges and spherical corners.
2. **Instances.** Each particle is an instance of the template with a position, a rotation and a scale, drawn
   with a single `InstancedMesh` per shape.
3. **Orientation from VTU.** The VTU file only gives vertex positions. The rotation mapping the template vertices
   onto the particle vertices is recovered with Horn's quaternion method (the largest eigenvector of a 4×4
   symmetric matrix, computed with Jacobi iterations). The residual is about \(10^{-11}\) on exaDEM outputs:
   the fit is exact.
4. **Orientation from dumps.** Read directly from the `orient` quaternion; the template is the shape of the
   `.shp` file.

**Spheres** (and sphere clusters) are drawn as **impostors**: one screen-aligned quad per sphere, where the
fragment shader intersects the view ray with the sphere, computes the exact normal and writes the correct depth.
Spheres are perfectly round and cost almost nothing, even for hundreds of thousands of them.

## Picking

Ten times per second, the scene is rendered into a 1×1 pixel target under the crosshair, with a shader that
encodes the particle index as a colour. Reading that pixel gives the aimed particle without any CPU ray casting.

## Colours

For each time step, a per-particle colour is computed from the chosen field and colormap, then written into the
per-instance colour buffers (instanced meshes and impostors).

## Dump format reference

exaNBody dumps (`SimDumpHeader`, version 1.x) are laid out as follows (little endian):

| Offset | Type | Content |
|---|---|---|
| 0 | `u64` | version (1003 for v1.3) |
| 8 | `u32` | number of fields |
| 16 | `u64` | tuple size |
| 24 | `u64[128]` | byte size of each field |
| 1048 | `char[128][32]` | field names (`rx`, `ry`, `rz`, `vx`…, `orient`, `homothety`, `type`, `id`…) |
| 5144 | `u64`, `u64`, `f64` | number of particles, time step, physical time |
| 5168 | `Domain` | bounds (6 × `f64`), grid dimensions, cell size, `xform` (3×3 `f64`, at +80)… |
| S − 40 | 5 × `u64` | optional header offset (= S, the header size), chunk table offset, data offset, optional header size, chunk count |

Then a **chunk table** of `{ offset: u64, size: u32, n: i32 }` entries, and the chunks. Each chunk holds `|n|`
particles stored as structure-of-arrays (one array per field, each padded to 8 bytes), zlib-compressed with
`compress2` — or stored raw when compression does not reduce the size. When `n < 0`, optional per-cell data
(interactions) follows the arrays, and `size` is then the *raw* size (the compressed size is the distance to the
next chunk).
