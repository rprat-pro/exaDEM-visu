#!/usr/bin/env python3
"""Local server for the exaDEM first-person viewer.

    python3 serve.py <dossier_de_sortie> [--port 8000] [--host 127.0.0.1]

<dossier_de_sortie> is the run directory (or its ParaviewOutputFiles / CheckpointFiles
sub-directory): ParaView outputs (.pvtu...) and/or binary dumps (.dump) + shape file (.shp). The viewer is then available at http://localhost:8000/ .
The .shp / .stl files of the case directory (the parent of the run directory, where the .msp lives) that the .msp of
this run references are also served, under "_case/".
Without a folder, the page lets you pick one from the browser.
"""
import argparse
import http.server
import json
import os
import posixpath
import re
import time
import socketserver
import sys
import urllib.parse
import webbrowser

WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")
EXTS = (".pvtu", ".pvtp", ".pvtr", ".vtu", ".vtp", ".vtr", ".vtk", ".dump", ".shp", ".stl")
CASE_EXTS = (".shp", ".stl")
CASE = "_case/"


def is_run_dir(d):
    return any(os.path.isdir(os.path.join(d, x)) for x in ("ParaviewOutputFiles", "CheckpointFiles"))


def msp_references(parent, run_name):
    """.stl/.shp names referenced by the .msp of the case directory that writes into `run_name`
    (io_config dir_name), and by the .msp files it includes"""
    try:
        msps = [f for f in os.listdir(parent) if f.lower().endswith(".msp")]
    except OSError:
        return set()
    read = lambda f: open(os.path.join(parent, f), errors="replace").read()
    dir_re = re.compile(r"""dir_name\s*:\s*["']?([^"'\s#]+)""")
    todo = [f for f in msps if run_name in dir_re.findall(read(f))]
    seen, refs = set(), set()
    while todo:
        f = todo.pop()
        if f in seen or not os.path.isfile(os.path.join(parent, f)):
            continue
        seen.add(f)
        text = read(f)
        # ignore comments, then take every token that looks like a .stl / .shp / .msp file name
        text = "\n".join(line.split("#", 1)[0] for line in text.splitlines())
        for tok in re.findall(r"""[\w./-]+\.(?:stl|shp|msp)\b""", text, re.I):
            name = os.path.basename(tok)
            if name.lower().endswith(".msp"):
                todo.append(name)
            else:
                refs.add(name)
    return refs


def case_files(root):
    """.shp/.stl files of the case directory (parent of a run directory) used by this run, i.e. referenced by the
    .msp whose io_config dir_name is the run directory. Other runs of the same case may use other meshes."""
    parent = os.path.dirname(root)
    if not is_run_dir(root) or parent == root:
        return []
    refs = msp_references(parent, os.path.basename(root))
    return sorted(f for f in os.listdir(parent)
                  if f.lower().endswith(CASE_EXTS) and f in refs and os.path.isfile(os.path.join(parent, f)))


def list_files(root):
    out = []
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if not x.startswith(".")]
        for f in files:
            if f.lower().endswith(EXTS):
                out.append(os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/"))
    return sorted(out) + [CASE + f for f in case_files(root)]


def make_handler(data_root):
    # identifies the served folder: a page opened on another folder (server restarted) detects the change
    root_id = "%x" % (hash((data_root, time.time())) & 0xFFFFFFFF)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=WEB, **kw)

        def log_message(self, fmt, *args):
            if "--verbose" in sys.argv:
                super().log_message(fmt, *args)

        def end_headers(self):
            self.send_header("Cache-Control", "no-cache")
            super().end_headers()

        def do_GET(self):
            path = urllib.parse.urlparse(self.path).path
            if path in ("/api/files", "/api/root"):
                info = {"root": os.path.basename(os.path.normpath(data_root or "")), "id": root_id}
                if path == "/api/files":
                    info["files"] = list_files(data_root) if data_root else []
                body = json.dumps(info).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if path.startswith("/data/"):
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                if q.get("root", [root_id])[0] != root_id:
                    # a page still open on a folder served before: never mix two runs
                    self.send_error(409, "Le serveur sert maintenant un autre dossier : recharger la page")
                    return
            super().do_GET()

        def translate_path(self, path):
            path = urllib.parse.unquote(urllib.parse.urlparse(path).path)
            if data_root and path.startswith("/data/"):
                rel = posixpath.normpath(path[len("/data/"):]).lstrip("/")
                if rel.startswith(CASE):
                    name = rel[len(CASE):]
                    if name in case_files(data_root):
                        return os.path.join(os.path.dirname(data_root), name)
                    return os.path.join(data_root, "__forbidden__")
                full = os.path.realpath(os.path.join(data_root, rel))
                if full == data_root or full.startswith(data_root + os.sep):
                    return full
                return os.path.join(data_root, "__forbidden__")
            return super().translate_path(path)

    return Handler


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("data", nargs="?", help="dossier contenant les sorties ParaView d'exaDEM")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    root = None
    if args.data:
        root = os.path.realpath(args.data)
        if not os.path.isdir(root):
            sys.exit(f"Dossier introuvable : {args.data}")
        # given ParaviewOutputFiles (or CheckpointFiles): serve the whole run directory, so that
        # dumps, shape files and ParaView outputs are all available
        parent = os.path.dirname(root)
        if os.path.basename(root) in ("ParaviewOutputFiles", "ParaviewOutput", "CheckpointFiles") and is_run_dir(parent):
            root = parent
        n = len(list_files(root))
        print(f"Données : {root} ({n} fichiers)")

    socketserver.TCPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer((args.host, args.port), make_handler(root))
    url = f"http://localhost:{args.port}/"
    print(f"Visualiseur : {url}   (Ctrl+C pour arrêter)")
    if not args.no_browser:
        try:
            webbrowser.open(url)
        except Exception:
            pass
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
