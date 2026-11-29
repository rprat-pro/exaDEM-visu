---
icon: lucide/clapperboard
---

# Making movies

Two ways, in *Réglages › Film*.

## MP4 export over time steps

*🎬 Exporter le film (MP4)* walks through a range of time steps and encodes each frame in H.264. The timing is
exact: a time step that is slow to load does not drop frames.

| Setting | Meaning |
|---|---|
| *Du pas n°* / *Au pas n°* | first / last time step index (both directions allowed) |
| *Pas de temps / s* | time steps shown per second of video |
| *Images / s vidéo* | video frame rate (24, 25, 30, 50, 60) |
| *Rotation caméra (°/s)* | automatic orbit around the scene centre |
| *Qualité* | bitrate: *normale*, *haute*, *très haute* |
| *Incruster pas + légende* | overlay the data set name, the time step and the colour legend |

- The movie starts from the current camera. If a particle is followed (++v++), the camera follows it during the
  whole movie.
- A progress bar shows the remaining time; *Arrêter* stops the export and still saves what has been encoded.
- During the export, the time-step keys are disabled and the aimed particle is not highlighted.
- The file is downloaded as `exadem_<first step>-<last step>.mp4`.

!!! tip "Fixed colour scale"
    With *Échelle auto* checked, the colour range changes at every step. For a movie, set *Min* / *Max* to keep
    the same scale.

!!! warning "Browser support"
    The export uses WebCodecs: Chrome or Edge (recent Firefox also works). The MP4 muxer is loaded from the CDN
    on first use.

## Free recording

++m++ (or *⏺ Enregistrement libre*) records in real time what is displayed while you fly — MP4 when the browser
supports it, WebM otherwise. A blinking **● REC** is shown; ++m++ again stops and downloads the file.

## Resolution

The video has the size of the browser window. Maximise the window or use full screen (++f11++) before recording.
The interface (panels, legend) is not part of the video, except for the optional overlay.
