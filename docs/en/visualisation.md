---
icon: lucide/palette
---

# Visualisation

## Colouring by field

*Réglages › Couleurs › Champ* lists every particle field:

| Field type | Choices |
|---|---|
| scalar | the value |
| vector (3 components) | magnitude `|·|`, `x`, `y`, `z` |
| tensor (9 components, e.g. `stress`) | Frobenius norm `|·|`, `tr/3` (mean stress), each component `xx` … `zz` |
| other | magnitude and each component |
| *Uniforme* | a single colour |

++g++ cycles through the scalars and magnitudes without opening the panel.

**Palettes**: *catégories* (distinct colours for integer fields), `viridis`, `plasma`, `inferno`, `turbo`,
`coolwarm`, `grays`. Integer-like fields (`type`, `group`, `cluster`, `id`) switch to *catégories* automatically.

**Range**: with *Échelle auto* checked, the range is recomputed at every time step. To compare steps (or for a
movie), enter *Min* and *Max*: this unchecks *Échelle auto* and freezes the scale.

The legend (bottom left) shows the colour scale, or the colour of each category (up to 12 values).

<figure markdown="span">
  ![Octahedra coloured by velocity magnitude](images/drum.png){ width="800" }
  <figcaption>Rotating drum, velocity magnitude with the turbo palette; the drum cylinder layer is semi-transparent.</figcaption>
</figure>

## Shapes

- *Arrondi Minkowski*: draws rounded spheropolyhedra (default). Unchecked, the core polyhedra are drawn with
  flat faces.
- *Arêtes (formes non arrondies)* and *Épaisseur arêtes*: dark polygon edges, drawn on non-rounded shapes.

## Clipping plane

To look inside a packing, enable *Coupe* (++k++), choose the axis (*Axe de coupe*, data axes x / y / z), move
the plane with *Position coupe* and flip the kept side with *Inverser coupe*. Spheres are clipped by their centre
(whole spheres are kept or removed), polyhedra are cut by the plane.

<figure markdown="span">
  ![Clipping plane through a rotating drum](images/clip.png){ width="800" }
  <figcaption>Half of the mixed drum removed with a clipping plane along x: the flowing layer is visible at the top.</figcaption>
</figure>

## Layers

Drivers, contact network, OBB and the other series are listed in *Réglages › Calques*, each with *Visible*,
*Opacité* and *Couleur*. The contact network is coloured by the normal force magnitude \(|f_n|\) (normalised by
its maximum at each step).

For dumps, *Données › Boîte du domaine* draws the simulation box, deformed by the domain transformation when
the box is compressed or sheared.

## View settings

| Setting | Use |
|---|---|
| *Axe vertical* | which data axis is "up" (gravity in exaDEM is usually −Z) |
| *Champ de vision* | wider for immersion, narrower for less distortion |
| *Lampe frontale* (++l++) | light attached to the camera, useful inside packings |
| *Brouillard* (++f++) | depth cue in large domains |
| *Grille* | ground grid below the particles |
| *Fond* (++b++) | background colour; ++b++ toggles white / dark (handy for slides and papers). The text over the view, the grid and the movie overlay adapt to it; the choice is remembered by the browser |
