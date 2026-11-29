---
icon: lucide/box
---

# exaDEM-visu

<div class="hero" markdown>
<div class="tagline">Walk <span>inside</span> your exaDEM simulations.</div>

exaDEM-visu is a first-person, video-game-like viewer for [exaDEM](https://github.com/Collab4exaNBody/exaDEM)
outputs. Fly through a granular packing, step through time, aim at a grain to read its fields, ride along with a
particle inside a rotating drum, and record movies — all in a web browser, with no installation beyond Python.
</div>

<figure markdown="span">
  ![Spheres and rounded octahedra in a rotating drum](images/hero.png){ width="900" }
  <figcaption>Mixed rotating drum: 54,000 particles (sphere clusters and rounded octahedra), seen from the free surface.</figcaption>
</figure>

<div class="grid cards" markdown>

-   :material-rocket-launch-outline:{ .lg .middle } __Start in one command__

    ---

    ```bash
    python3 serve.py path/to/run_directory
    ```

    Then open <http://localhost:8000/> and click to enter the simulation.

    [:octicons-arrow-right-24: Getting started](install.md)

-   :material-shape-outline:{ .lg .middle } __True spheropolyhedra__

    ---

    Polyhedra are drawn with their Minkowski rounding, sphere clusters as perfect spheres.
    Orientation is recovered exactly from the vertices (VTU) or read from the quaternion (dump).

    [:octicons-arrow-right-24: Supported data](data.md)

-   :material-gamepad-variant-outline:{ .lg .middle } __Game-like controls__

    ---

    WASD / ZQSD flight, sprint, time stepping, crosshair inspection, follow-a-grain camera,
    clipping plane, field colouring.

    [:octicons-arrow-right-24: Interface & controls](interface.md)

-   :material-movie-open-outline:{ .lg .middle } __Movies__

    ---

    Frame-exact MP4 or animated GIF export over a range of time steps (with camera orbit and overlays),
    or real-time recording of your flight.

    [:octicons-arrow-right-24: Making movies](movies.md)

</div>

## What it reads

| Source | Content | Notes |
|---|---|---|
| `exadem_<step>.pvtu` | polyhedral particles (VTK polyhedron cells) + all cell fields | rounding radius deduced from the `radius` field |
| `exadem_<step>.pvtp` | sphere simulations (point clouds) | one sphere per point, radius from `radius` |
| `*.dump` + `.shp` | exaNBody/exaDEM binary dumps + shape file | exact geometry, physical time, deformed boxes |
| other `<name>_<step>.vtp/.pvtp/.vtk` | drivers, contact network, OBB, interfaces… | shown as toggleable layers |

## A few pictures

<div class="grid" markdown>

![Octahedra in a rotating drum coloured by velocity](images/drum.png)

![Rounded dodecahedra in a triperiodic compression](images/dodeca.png)

![Dump of a sphere-cluster compression with its deformed box](images/dump.png)

![Selected particle and its fields](images/selection.png)

</div>

!!! note "Interface language"
    The application interface is in French. This documentation quotes the French labels and gives their
    English meaning, e.g. *Couleurs* (Colours) › *Champ* (Field).
