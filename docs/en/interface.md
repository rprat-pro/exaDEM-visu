---
icon: lucide/gamepad-2
---

# Interface & controls

## Screen layout

| Area | Content |
|---|---|
| top left | data set, number of particles / triangles / spheres, FPS, camera position (data coordinates), speed factor |
| centre | crosshair (when the mouse is captured) and the fields of the aimed particle |
| left | the *Sélection* panel (selected particle), the colour legend |
| bottom | timeline: play / pause button, slider, step number (and physical time for dumps) |
| right | settings panel *Réglages*, usable when the mouse is released (++escape++) |
| top centre | blinking **● REC** while recording |

## Keyboard and mouse

Movement keys follow the **physical position** on the keyboard (WASD on QWERTY = ZQSD on AZERTY).
Letter shortcuts follow the **typed letter**, whatever the layout.

| Key | Action |
|---|---|
| click | capture the mouse / select the aimed particle |
| ++w++ ++a++ ++s++ ++d++ (QWERTY) · ++z++ ++q++ ++s++ ++d++ (AZERTY) | move forward / left / back / right (in the look direction) |
| ++space++ or ++e++ | move up |
| ++c++ (or ++a++ on AZERTY, ++q++ on QWERTY) | move down |
| ++shift++ | sprint (×4) |
| mouse wheel, ++1++ … ++9++ | movement speed |
| ++arrow-left++ ++arrow-right++ | previous / next time step |
| ++home++ ++end++ | first / last time step |
| ++p++ or ++enter++ | play / pause |
| ++v++ | attach the camera to the selected particle (follow mode) |
| ++t++ | teleport in front of the selected particle |
| ++g++ | cycle through coloured fields |
| ++k++ | clipping plane on / off |
| ++f++ | fog |
| ++l++ | headlamp |
| ++b++ | white / dark background |
| ++m++ | start / stop real-time video recording |
| ++i++ | PNG screenshot |
| ++h++ | hide / show the interface |
| ++r++ | reset the view |
| ++escape++ | release the mouse |

## Settings panel (*Réglages*)

The panel is organised in folders. French label → meaning:

=== "Données (Data)"

    | Label | Meaning |
    |---|---|
    | *Particules* | particle source when several exist (VTU / PVTP series, dump series) |
    | *Formes (.shp)* | shape file used to read dumps |
    | *Charger un .shp…* | load a shape file from disk |
    | *Boîte du domaine* | draw the simulation domain (dumps) |

=== "Couleurs (Colours)"

    | Label | Meaning |
    |---|---|
    | *Champ* | coloured field (and component / magnitude) |
    | *Palette* | colormap; *catégories* for integer fields |
    | *Échelle auto* | automatic range, recomputed at each step |
    | *Min* / *Max* | fixed range (unchecks *Échelle auto*) |
    | *Arrondi Minkowski* | draw the rounded (Minkowski) shapes |
    | *Arêtes (formes non arrondies)* | dark edges on non-rounded polyhedra |
    | *Épaisseur arêtes* | edge width |

=== "Vue (View)"

    | Label | Meaning |
    |---|---|
    | *Axe vertical* | up axis of the data (Z by default) |
    | *Champ de vision* | field of view (degrees) |
    | *Lampe frontale* | light attached to the camera |
    | *Brouillard* | distance fog |
    | *Grille* | ground grid |
    | *Fond* | background colour (++b++: white / dark) |
    | *Coupe*, *Axe de coupe*, *Position coupe*, *Inverser coupe* | clipping plane |

=== "Temps (Time)"

    | Label | Meaning |
    |---|---|
    | *Images / s* | playback speed (time steps per second) |
    | *Boucle* | loop playback |
    | *Cache (pas)* | number of time steps kept in memory |

=== "Film (Movie)"

    See [Making movies](movies.md).

=== "Calques (Layers)"

    One sub-folder per extra series (drivers, contacts, OBB…): *Visible*, *Opacité* (opacity), *Couleur* (colour).

## URL parameters

| Parameter | Effect |
|---|---|
| `?nohelp` | do not show the start overlay (useful for kiosks and automated screenshots) |
