---
icon: lucide/crosshair
---

# Inspecting particles

## Aim

When the mouse is captured, the particle under the crosshair is slightly highlighted and its fields are
displayed next to the crosshair: every cell field (vectors with their magnitude, tensors with norm and
`tr/3`) and the centre position.

## Select

**Click** to select the aimed particle (click on empty space to clear the selection). The selected particle is
highlighted in magenta and its fields stay displayed in the *Sélection* panel, updated at every time step.

The selection is tracked by the particle `id`, so it stays on the same grain when you change time step, or
when you switch between VTU and dump sources.

<figure markdown="span">
  ![Selected particle and its fields](images/selection.png){ width="800" }
  <figcaption>Selected dodecahedron (magenta) and the <em>Sélection</em> panel.</figcaption>
</figure>

## Follow a grain

Press ++v++ with a selected particle: the camera is attached to it. At each time step, the camera moves by the
displacement of the grain, while you keep looking around and moving freely. Combined with playback (++p++), you
ride along with the particle — for instance through the flowing layer of a rotating drum. ++v++ again detaches
the camera.

## Teleport

++t++ places the camera in front of the selected particle, along your current look direction.
