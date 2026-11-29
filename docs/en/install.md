---
icon: lucide/rocket
---

# Getting started

## Requirements

- **Python 3** (standard library only) to run the small local server.
- A recent **web browser with WebGL 2**: Chrome, Edge or Firefox. Chrome or Edge are recommended for the MP4
  export (WebCodecs).
- An **Internet connection on first load**: three.js (and, for movies, the MP4 muxer and GIF encoder) are loaded from the
  jsDelivr CDN, then cached by the browser.

Nothing has to be compiled or installed.

```bash
git clone https://github.com/rprat-pro/exaDEM-visu.git
cd exaDEM-visu
```

## Launch on a simulation

Pass the **run directory** of an exaDEM simulation (the one that contains `ParaviewOutputFiles/` and/or
`CheckpointFiles/`):

```bash
python3 serve.py ~/build-exaDEM/rotating_drum/PolyhedraRotatingDrumMixteDir
```

```text
Données : /home/me/build-exaDEM/rotating_drum/PolyhedraRotatingDrumMixteDir (106 fichiers)
Visualiseur : http://localhost:8000/   (Ctrl+C pour arrêter)
```

Open <http://localhost:8000/> (the server tries to open it for you).

!!! tip "Which folder?"
    If you pass `ParaviewOutputFiles` or `CheckpointFiles`, the server automatically serves the parent run
    directory, so that ParaView outputs, dumps and the shape file are all available.

### Server options

| Option | Default | Meaning |
|---|---|---|
| `--port` | `8000` | HTTP port |
| `--host` | `127.0.0.1` | listening address (use `0.0.0.0` to reach it from another machine — the data is then exposed on your network) |
| `--no-browser` | — | do not try to open a browser |
| `--verbose` | — | log every HTTP request |

### Without the server

Run `python3 serve.py` without argument (or open the page served from anywhere): a start screen lets you
**pick a folder** or **drag and drop** it onto the page. Files are then read directly by the browser.

## First steps

<figure markdown="span">
  ![Start screen with key bindings](images/help.png){ width="800" }
</figure>

1. **Click** in the view: the mouse is captured and you control the camera.
2. Fly with ++w++ ++a++ ++s++ ++d++ (QWERTY) or ++z++ ++q++ ++s++ ++d++ (AZERTY), ++space++ to go up,
   ++c++ to go down, ++shift++ to sprint, mouse wheel to change speed.
3. Step through time with ++arrow-left++ / ++arrow-right++, play with ++p++.
4. Aim at a particle with the crosshair: its fields are displayed. Click to select it, ++v++ to ride along.
5. Press ++escape++ to release the mouse and use the settings panel (*Réglages*) on the right.

The complete list of keys is in [Interface & controls](interface.md).

### On WSL

The server runs in WSL and the page opens in the Windows browser: `http://localhost:8000/` is forwarded
automatically by WSL 2. If the browser does not open by itself, copy the URL printed by `serve.py`.
