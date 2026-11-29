---
icon: lucide/clapperboard
---

# Making movies

Two ways, in *Réglages › Film*.

## Export over time steps (MP4 or GIF)

*🎬 Exporter le film* walks through a range of time steps and encodes each frame, either as an **MP4** video
(H.264) or as an **animated GIF**. The timing is exact: a time step that is slow to load does not drop frames.

| Setting | Meaning |
|---|---|
| *Format* | *MP4* (H.264 video) or *GIF* (animated image, loops forever) |
| *Du pas n°* / *Au pas n°* | first / last time step index (both directions allowed) |
| *Pas de temps / s* | time steps shown per second of video |
| *Images / s vidéo* | video frame rate (24, 25, 30, 50, 60) |
| *Rotation caméra (°/s)* | automatic orbit around the scene centre |
| *Qualité* | MP4 only — bitrate: *normale*, *haute*, *très haute* |
| *Largeur GIF* | GIF only — image width (320 to 1024 px, or *fenêtre* = window size); the height follows the window's aspect ratio |
| *Incruster pas + légende* | overlay the data set name, the time step and the colour legend |

- The movie starts from the current camera. If a particle is followed (++v++), the camera follows it during the
  whole movie.
- A progress bar shows the remaining time; *Arrêter* stops the export and still saves what has been encoded.
- During the export, the time-step keys are disabled and the aimed particle is not highlighted.
- The file is downloaded as `exadem_<first step>-<last step>.mp4` (or `.gif`).

!!! tip "Fixed colour scale"
    With *Échelle auto* checked, the colour range changes at every step. For a movie, set *Min* / *Max* to keep
    the same scale.

!!! note "GIF or MP4?"
    A GIF plays everywhere (slides, wikis, issues, chats) with no player, and loops. But it has only 256 colours
    per image (smooth colour gradients show banding) and it is much heavier than an MP4 of the same length:
    keep it short and small (480–640 px wide). The GIF frame rate is capped at 50 images/s, because GIF players
    slow down faster animations.

!!! warning "Browser support"
    The MP4 export uses WebCodecs: Chrome or Edge (recent Firefox also works). The GIF export works in every
    browser. The MP4 muxer and the GIF encoder are loaded from the CDN on first use.

## Free recording

++m++ (or *⏺ Enregistrement libre*) records in real time what is displayed while you fly — MP4 when the browser
supports it, WebM otherwise. A blinking **● REC** is shown; ++m++ again stops and downloads the file.

## Resolution

The video has the size of the browser window. Maximise the window or use full screen (++f11++) before recording.
The interface (panels, legend) is not part of the video, except for the optional overlay.
