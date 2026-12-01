// Data sources: files served by serve.py, or a local folder picked / dropped in the browser.
// Both expose: list() -> relative paths, text(path), ref(path) (URL or File, sent to the worker).

export class ServerSource {
  constructor(files) { this.files = files; this.label = 'serveur'; }
  static async open() {
    const r = await fetch('api/files');
    if (!r.ok) return null;
    const j = await r.json();
    if (!j.files?.length) return null;
    const s = new ServerSource(j.files);
    s.label = j.root;
    s.rootId = j.id || '';
    return s;
  }
  list() { return this.files; }
  // absolute URL: the worker resolves relative URLs against its own location. ?root= lets the server refuse (409)
  // requests from a page opened while it was serving another folder.
  ref(path) {
    const u = new URL('data/' + path.split('/').map(encodeURIComponent).join('/'), location.href);
    if (this.rootId) u.searchParams.set('root', this.rootId);
    return u.href;
  }
  /** true when the server now serves another folder (restarted on another run) */
  async changed() {
    try { const r = await fetch('api/root', { cache: 'no-store' }); return r.ok && (await r.json()).id !== this.rootId; } catch { return false; }
  }
  async text(path) { const r = await fetch(this.ref(path)); if (!r.ok) throw new Error(`HTTP ${r.status} ${path}`); return r.text(); }
}

export class LocalSource {
  constructor(map, label) { this.map = map; this.label = label; }
  /** from <input webkitdirectory> FileList */
  static fromFileList(fileList) {
    const map = new Map();
    let label = '';
    for (const f of fileList) {
      const p = f.webkitRelativePath || f.name;
      const parts = p.split('/');
      if (!label) label = parts[0];
      map.set(parts.length > 1 ? parts.slice(1).join('/') : p, f);
    }
    return new LocalSource(map, label);
  }
  /** from a drag & drop DataTransfer (folders are walked recursively) */
  static async fromDrop(dt) {
    const map = new Map();
    const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    const walk = async (entry, prefix) => {
      if (entry.isFile) {
        const f = await new Promise((res, rej) => entry.file(res, rej));
        map.set(prefix + entry.name, f);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch;
        do {
          batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          for (const e of batch) await walk(e, prefix + entry.name + '/');
        } while (batch.length);
      }
    };
    for (const e of entries) await walk(e, '');
    // strip a single common top folder
    const keys = [...map.keys()];
    const top = keys[0]?.split('/')[0];
    let label = 'fichiers déposés';
    if (keys.length && keys.every((k) => k.startsWith(top + '/'))) {
      label = top;
      const m2 = new Map();
      for (const [k, v] of map) m2.set(k.slice(top.length + 1), v);
      return new LocalSource(m2, label);
    }
    return new LocalSource(map, label);
  }
  list() { return [...this.map.keys()]; }
  ref(path) { const f = this.map.get(normalize(path)); if (!f) throw new Error('Fichier introuvable : ' + path); return f; }
  async text(path) { return this.ref(path).text(); }
}

export function normalize(path) {
  const out = [];
  for (const s of path.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') out.pop(); else out.push(s);
  }
  return out.join('/');
}
export function dirname(path) { const i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i + 1); }

/**
 * Groups files into time series: "<dir>/<prefix>_<step>.<ext>".
 * Returns [{ key, prefix, dir, ext, frames: Map(step -> path) }]
 */
export function findSeries(paths) {
  const series = new Map();
  const re = /^(.*?)([^/]*?)_(\d+)\.(pvtu|pvtp|pvtr|vtu|vtp|vtr|vtk|dump|stl)$/i;
  for (const p of paths) {
    const m = p.match(re);
    if (!m) {
      // single dump / STL mesh without step number in its name (e.g. restart file, driver geometry): one-frame series
      const d = p.match(/^(.*?)([^/]+)\.(dump|stl)$/i);
      if (d) series.set(p, { key: p, prefix: d[2], dir: d[1], ext: d[3].toLowerCase(), frames: new Map([[0, p]]), static: true });
      continue;
    }
    const [, dir, prefix, step, ext] = m;
    // serial pieces referenced by a parallel file (e.g. exadem_000/000000.vtu) are not series
    if (/^\d+$/.test(prefix + step) && /_\d+\/$/.test(dir)) continue;
    const key = dir + prefix + '.' + ext.toLowerCase();
    if (!series.has(key)) series.set(key, { key, prefix, dir, ext: ext.toLowerCase(), frames: new Map() });
    series.get(key).frames.set(+step, p);
  }
  // drop serial series when a parallel one with the same name exists
  const out = [...series.values()].filter((s) => !(s.ext === 'vtu' && series.has(s.dir + s.prefix + '.pvtu'))
    && !(s.ext === 'vtp' && series.has(s.dir + s.prefix + '.pvtp'))
    && !(s.ext === 'vtr' && series.has(s.dir + s.prefix + '.pvtr')));
  return out.sort((a, b) => a.key.localeCompare(b.key));
}
