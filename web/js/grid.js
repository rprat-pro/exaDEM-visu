// Streaming reader for VTK XML rectilinear grids (.vtr pieces of a .pvtr), as written by hippoLBM / exaCoLD.
// These files are big (ASCII, ~40 bytes per point): the file is parsed while it downloads, without ever building
// the whole text, ghost layers are dropped and, above a point budget, only every `stride`-th node is kept.
//
// readRectilinear(refs, { whole, budget }) -> {
//   dims: [nx, ny, nz], stride, coords: [Float32Array x, y, z],
//   fields: { name: { data: Float32Array (nx*ny*nz*ncomp, x fastest), ncomp } }
// }

const LT = 60, GT = 62;

function attr(tag, name) {
  const m = tag.match(new RegExp('\\b' + name + '\\s*=\\s*"([^"]*)"'));
  return m ? m[1] : null;
}
const extent = (s) => s.trim().split(/\s+/).map(Number);

async function* chunks(ref) {
  let stream;
  if (typeof ref === 'string') {
    const r = await fetch(ref);
    if (!r.ok) throw new Error(`HTTP ${r.status} : ${ref}`);
    stream = r.body;
  } else stream = ref.stream(); // File
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    yield value;
  }
}

const POW10 = Array.from({ length: 64 }, (_, i) => 10 ** i);

export async function readRectilinear(refs, opts = {}) {
  const budget = opts.budget || 8e6;
  let whole = opts.whole || null;         // [x0 x1 y0 y1 z0 z1] without ghosts
  let stride = 0, dims = null, coords = null, maps = null;
  const fields = {};

  const setup = () => {
    const n = [0, 1, 2].map((a) => whole[2 * a + 1] - whole[2 * a] + 1);
    stride = Math.max(1, Math.ceil(Math.cbrt((n[0] * n[1] * n[2]) / budget)));
    dims = n.map((k) => Math.floor((k - 1) / stride) + 1);
    coords = dims.map((k) => new Float32Array(k));
  };

  for (const ref of refs) {
    // per-piece parser state
    let mode = 0;            // 0 text, 1 tag, 2 numbers
    let tag = '';
    let pieceExt = null, inCoords = false, inPointData = false, coordAxis = 0;
    // current array sink
    let sink = 0;            // 0 ignore, 1 coordinate, 2 point data
    let out = null, nc = 1, comp = 0, pi = 0, pj = 0, pk = 0, base = -1, lnx = 0, lny = 0;
    let cmap = null, cidx = 0;
    // number state
    let inNum = false, neg = false, mant = 0, fracDigits = 0, inFrac = false, inExp = false, expNeg = false, exp = 0, odd = '';

    const pieceMaps = () => {
      // local index (piece extent, ghosts included) -> kept index along each axis, or -1
      maps = [0, 1, 2].map((a) => {
        const lo = pieceExt[2 * a], hi = pieceExt[2 * a + 1], m = new Int32Array(hi - lo + 1).fill(-1);
        for (let g = lo; g <= hi; g++) {
          const d = g - whole[2 * a];
          if (d >= 0 && g <= whole[2 * a + 1] && d % stride === 0) m[g - lo] = d / stride;
        }
        return m;
      });
      lnx = maps[0].length; lny = maps[1].length;
    };

    const put = (v) => {
      if (sink === 2) {
        if (base >= 0) { const dx = maps[0][pi]; if (dx >= 0) out[(base + dx) * nc + comp] = v; }
        if (++comp === nc) {
          comp = 0;
          if (++pi === lnx) {
            pi = 0;
            if (++pj === lny) { pj = 0; pk++; }
            const dy = maps[1][pj], dz = maps[2][pk];
            base = dy >= 0 && dz >= 0 ? (dz * dims[1] + dy) * dims[0] : -1;
          }
        }
      } else if (sink === 1) {
        if (cidx < cmap.length && cmap[cidx] >= 0) coords[coordAxis][cmap[cidx]] = v;
        cidx++;
      }
    };
    const endNum = () => {
      let v;
      if (odd) { v = parseFloat(odd); odd = ''; } else {
        const e = (expNeg ? -exp : exp) - fracDigits;
        v = e >= 0 ? mant * (POW10[e] ?? 10 ** e) : mant / (POW10[-e] ?? 10 ** -e);
        if (neg) v = -v;
      }
      inNum = false;
      put(v);
    };

    const openTag = (t) => {
      const name = t.match(/^\/?\s*([A-Za-z]+)/)?.[1];
      const closing = t[0] === '/';
      if (name === 'RectilinearGrid' && !closing && !whole) whole = extent(attr(t, 'WholeExtent'));
      else if (name === 'Piece' && !closing) {
        pieceExt = extent(attr(t, 'Extent'));
        if (!whole) whole = pieceExt.slice();
        if (!dims) setup();
        pieceMaps();
      } else if (name === 'Coordinates') { inCoords = !closing; coordAxis = 0; }
      else if (name === 'PointData') inPointData = !closing;
      else if (name === 'DataArray' && !closing && !t.trimEnd().endsWith('/')) {
        const fmt = (attr(t, 'format') || 'ascii').toLowerCase();
        if (fmt !== 'ascii') throw new Error(`grille VTK : format « ${fmt} » non géré (seul l'ASCII l'est)`);
        sink = 0;
        if (inCoords) {
          sink = 1; cidx = 0; cmap = maps[coordAxis];
        } else if (inPointData) {
          const nm = attr(t, 'Name') || 'champ';
          nc = +(attr(t, 'NumberOfComponents') || 1);
          if (!fields[nm]) fields[nm] = { data: new Float32Array(dims[0] * dims[1] * dims[2] * nc), ncomp: nc };
          out = fields[nm].data; sink = 2; comp = 0; pi = 0; pj = 0; pk = 0;
          const dy = maps[1][0], dz = maps[2][0];
          base = dy >= 0 && dz >= 0 ? (dz * dims[1] + dy) * dims[0] : -1;
        }
        return 2; // numbers follow
      } else if (name === 'DataArray' && closing && inCoords) coordAxis++;
      return 0;
    };

    for await (const buf of chunks(ref)) {
      for (let i = 0, n = buf.length; i < n; i++) {
        const c = buf[i];
        if (mode === 2) {
          // ---- numbers
          if (c >= 48 && c <= 57) {
            if (!inNum) { inNum = true; neg = false; mant = 0; fracDigits = 0; inFrac = false; inExp = false; expNeg = false; exp = 0; }
            if (inExp) exp = exp * 10 + (c - 48);
            else { mant = mant * 10 + (c - 48); if (inFrac) fracDigits++; }
          } else if (c === 32 || c === 10 || c === 13 || c === 9) {
            if (inNum) endNum();
          } else if (c === 46) { // .
            if (!inNum) { inNum = true; neg = false; mant = 0; fracDigits = 0; inExp = false; expNeg = false; exp = 0; }
            inFrac = true;
          } else if (c === 45 || c === 43) { // - +
            if (inNum && inExp) expNeg = c === 45;
            else { inNum = true; neg = c === 45; mant = 0; fracDigits = 0; inFrac = false; inExp = false; expNeg = false; exp = 0; }
          } else if ((c === 101 || c === 69) && inNum && !odd) { // e E
            inExp = true;
          } else if (c === LT) {
            if (inNum) endNum();
            mode = 1; tag = '';
          } else {
            // nan, inf...: slow path
            if (!inNum) { inNum = true; neg = false; mant = 0; fracDigits = 0; inFrac = false; inExp = false; expNeg = false; exp = 0; }
            odd += String.fromCharCode(c);
          }
        } else if (mode === 1) {
          if (c === GT) { mode = openTag(tag); tag = ''; }
          else tag += String.fromCharCode(c);
        } else if (c === LT) { mode = 1; tag = ''; }
      }
    }
  }
  if (!dims) throw new Error('grille VTK vide');
  return { dims, stride, coords, fields };
}
