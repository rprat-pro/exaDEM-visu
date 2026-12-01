import { readRectilinear } from './grid.js';
// Parsing / geometry building off the main thread.
import { parseXMLVTK, parseLegacyVTK, inflate } from './vtk.js';

async function readText(ref) {
  if (typeof ref === 'string') {
    const r = await fetch(ref);
    if (!r.ok) throw new Error(`HTTP ${r.status} : ${ref}`);
    return r.text();
  }
  return ref.text(); // File
}

async function readBuffer(ref) {
  if (typeof ref === 'string') {
    const r = await fetch(ref);
    if (!r.ok) throw new Error(`HTTP ${r.status} : ${ref}`);
    return r.arrayBuffer();
  }
  return ref.arrayBuffer(); // File
}

/** STL mesh, binary or ASCII -> { points, polys } (vertices shared by position) */
function parseSTL(buf) {
  const dv = new DataView(buf);
  const nBin = buf.byteLength >= 84 ? dv.getUint32(80, true) : -1;
  const tri = [];
  if (nBin >= 0 && 84 + 50 * nBin === buf.byteLength) {
    for (let t = 0; t < nBin; t++) {
      const o = 84 + 50 * t + 12; // skip the normal
      for (let k = 0; k < 9; k++) tri.push(dv.getFloat32(o + 4 * k, true));
    }
  } else {
    const text = new TextDecoder().decode(buf);
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    let m;
    while ((m = re.exec(text))) tri.push(+m[1], +m[2], +m[3]);
    if (!tri.length) throw new Error('STL vide ou illisible');
    tri.length -= tri.length % 9;
  }
  // merge identical vertices, so that smooth parts get smooth normals
  const map = new Map(), pts = [], polys = [];
  for (let i = 0; i < tri.length; i += 9) {
    const c = [];
    for (let k = 0; k < 9; k += 3) {
      const key = tri[i + k] + ',' + tri[i + k + 1] + ',' + tri[i + k + 2];
      let id = map.get(key);
      if (id === undefined) { id = pts.length / 3; map.set(key, id); pts.push(tri[i + k], tri[i + k + 1], tri[i + k + 2]); }
      c.push(id);
    }
    if (c[0] !== c[1] && c[1] !== c[2] && c[0] !== c[2]) polys.push(c);
  }
  return { points: Float32Array.from(pts), polys, lines: [], pointData: {} };
}

// ---------- rotation fitting (Horn's quaternion method) ----------
// Largest eigenvector of a symmetric 4x4 matrix, Jacobi iterations.
function maxEigenvector4(A) {
  const a = A.slice();
  const V = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += a[4 * p + q] ** 2;
    if (off < 1e-22) break;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
      const apq = a[4 * p + q];
      if (Math.abs(apq) < 1e-300) continue;
      const theta = (a[4 * q + q] - a[4 * p + p]) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) {
        const akp = a[4 * k + p], akq = a[4 * k + q];
        a[4 * k + p] = c * akp - s * akq; a[4 * k + q] = s * akp + c * akq;
      }
      for (let k = 0; k < 4; k++) {
        const apk = a[4 * p + k], aqk = a[4 * q + k];
        a[4 * p + k] = c * apk - s * aqk; a[4 * q + k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 4; k++) {
        const vkp = V[4 * k + p], vkq = V[4 * k + q];
        V[4 * k + p] = c * vkp - s * vkq; V[4 * k + q] = s * vkp + c * vkq;
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (a[5 * i] > a[5 * best]) best = i;
  return [V[best], V[4 + best], V[8 + best], V[12 + best]]; // (w, x, y, z)
}

/** Quaternion [x,y,z,w] and scale mapping centered template points A onto centered points B. */
function fitRotation(A, B, n) {
  let Sxx = 0, Sxy = 0, Sxz = 0, Syx = 0, Syy = 0, Syz = 0, Szx = 0, Szy = 0, Szz = 0, na = 0, nb = 0;
  for (let i = 0; i < n; i++) {
    const ax = A[3 * i], ay = A[3 * i + 1], az = A[3 * i + 2], bx = B[3 * i], by = B[3 * i + 1], bz = B[3 * i + 2];
    Sxx += ax * bx; Sxy += ax * by; Sxz += ax * bz;
    Syx += ay * bx; Syy += ay * by; Syz += ay * bz;
    Szx += az * bx; Szy += az * by; Szz += az * bz;
    na += ax * ax + ay * ay + az * az; nb += bx * bx + by * by + bz * bz;
  }
  const N = [
    Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx,
    Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz,
    Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy,
    Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz,
  ];
  const [w, x, y, z] = maxEigenvector4(N);
  const l = Math.hypot(w, x, y, z) || 1;
  return [x / l, y / l, z / l, w / l, na > 0 ? Math.sqrt(nb / na) : 1];
}

// ---------- particles (.pvtu of VTK_POLYHEDRON cells) ----------
// Output:
//  - templates: one per shape (type), vertices relative to the vertex centroid, faces, Minkowski radius
//    + per-instance [px,py,pz,qx,qy,qz,qw,scale] and cell index
//  - spheres: cells without faces (spheres, sphere clusters) -> one sphere per vertex
// Minkowski radius = radius field - max distance vertex/centroid (exact for centered shapes).
async function buildParticles(files) {
  const pieces = [];
  for (const f of files) {
    const vtk = await parseXMLVTK(await readText(f));
    pieces.push(...vtk.pieces);
  }
  // sphere simulations write point clouds (.vtp): one particle (sphere of radius "radius") per point
  for (const p of pieces) {
    if (p.nCells === 0 && p.nPoints > 0 && !p.Cells.connectivity) {
      const n = p.nPoints;
      p.nCells = n;
      p.cellData = p.pointData;
      p.Cells = { connectivity: { data: Float64Array.from({ length: n }, (_, i) => i) }, offsets: { data: Float64Array.from({ length: n }, (_, i) => i + 1) } };
    }
  }
  let nCells = 0;
  const fieldsInfo = {};
  for (const p of pieces) {
    nCells += p.nCells;
    for (const [k, a] of Object.entries(p.cellData)) fieldsInfo[k] = a.ncomp;
  }
  const centers = new Float32Array(nCells * 3);
  const sizes = new Float32Array(nCells);
  const cellData = {};
  for (const [k, nc] of Object.entries(fieldsInfo)) cellData[k] = { data: new Float64Array(nCells * nc), ncomp: nc };

  const templates = new Map(); // key -> { verts, faces, r, nv, inst: [], cells: [] }
  const sph = { c: [], r: [], cell: [] };
  const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
  let cbase = 0, fitErr = 0;
  const loc = new Float64Array(3 * 1024);

  for (const p of pieces) {
    const P = p.points.data;
    const conn = p.Cells.connectivity?.data;
    const offs = p.Cells.offsets?.data;
    const faces = p.Cells.faces?.data;
    const fo = p.Cells.faceoffsets?.data;
    const rad = p.cellData.radius?.data;
    const typ = p.cellData.type?.data;
    for (const [k, a] of Object.entries(p.cellData)) cellData[k].data.set(a.data, cbase * a.ncomp);
    let ptr = 0;
    for (let c = 0; c < p.nCells; c++) {
      const cid = cbase + c;
      const s = c === 0 ? 0 : offs[c - 1], e = offs[c], nv = e - s;
      let cx = 0, cy = 0, cz = 0;
      for (let j = s; j < e; j++) { const q = 3 * conn[j]; cx += P[q]; cy += P[q + 1]; cz += P[q + 2]; }
      cx /= nv || 1; cy /= nv || 1; cz /= nv || 1;
      let md = 0;
      const lv = nv * 3 <= loc.length ? loc : new Float64Array(nv * 3);
      for (let j = 0; j < nv; j++) {
        const q = 3 * conn[s + j];
        const x = P[q] - cx, y = P[q + 1] - cy, z = P[q + 2] - cz;
        lv[3 * j] = x; lv[3 * j + 1] = y; lv[3 * j + 2] = z;
        md = Math.max(md, Math.hypot(x, y, z));
      }
      let r = rad ? Math.max(0, rad[c] - md) : 0;
      // faces of this cell
      let nf = 0, faceStart = ptr;
      if (faces && !(fo && fo[c] < 0)) {
        nf = faces[ptr++];
        faceStart = ptr;
        let poly = 0;
        for (let k = 0; k < nf; k++) { const n = faces[ptr++]; if (n >= 3) poly++; ptr += n; }
        if (!poly) nf = 0;
      }
      centers[3 * cid] = cx; centers[3 * cid + 1] = cy; centers[3 * cid + 2] = cz;
      if (nf === 0) {
        // spheres / sphere clusters
        if (r <= 0) r = nv > 1 ? md * 0.5 : (rad ? rad[c] : 0.5);
        for (let j = 0; j < nv; j++) { sph.c.push(cx + lv[3 * j], cy + lv[3 * j + 1], cz + lv[3 * j + 2]); sph.r.push(r); sph.cell.push(cid); }
      } else {
        const key = (typ ? typ[c] : 'x') + '|' + nv + '|' + nf;
        let T = templates.get(key);
        if (!T) {
          // first cell of this shape defines the template (local frame = this cell's orientation)
          const base = new Map();
          for (let j = 0; j < nv; j++) base.set(conn[s + j], j);
          const fl = [];
          let fp = faceStart;
          for (let k = 0; k < nf; k++) { const n = faces[fp++]; fl.push(n); for (let j = 0; j < n; j++) fl.push(base.get(faces[fp + j]) ?? 0); fp += n; }
          T = { key, type: typ ? typ[c] : -1, verts: Float32Array.from(lv.subarray(0, 3 * nv)), faces: Int32Array.from(fl), r, nv, inst: [], cells: [] };
          T.ref = Float64Array.from(lv.subarray(0, 3 * nv));
          templates.set(key, T);
        }
        const [qx, qy, qz, qw, sc] = fitRotation(T.ref, lv, nv);
        // fit residual (relative), reported for diagnostics
        for (let j = 0; j < nv; j++) {
          const x = T.ref[3 * j], y = T.ref[3 * j + 1], z = T.ref[3 * j + 2];
          const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
          const rx = x + qw * tx + (qy * tz - qz * ty), ry = y + qw * ty + (qz * tx - qx * tz), rz = z + qw * tz + (qx * ty - qy * tx);
          fitErr = Math.max(fitErr, Math.hypot(sc * rx - lv[3 * j], sc * ry - lv[3 * j + 1], sc * rz - lv[3 * j + 2]) / (md || 1));
        }
        T.inst.push(cx, cy, cz, qx, qy, qz, qw, sc);
        T.cells.push(cid);
      }
      const size = md + r;
      sizes[cid] = size;
      bmin[0] = Math.min(bmin[0], cx - size); bmax[0] = Math.max(bmax[0], cx + size);
      bmin[1] = Math.min(bmin[1], cy - size); bmax[1] = Math.max(bmax[1], cy + size);
      bmin[2] = Math.min(bmin[2], cz - size); bmax[2] = Math.max(bmax[2], cz + size);
    }
    cbase += p.nCells;
  }
  const tpl = [...templates.values()].map((T) => ({
    key: T.key, type: T.type, verts: T.verts, faces: T.faces, r: T.r,
    inst: Float32Array.from(T.inst), cells: Float32Array.from(T.cells),
  }));
  const spheres = { centers: Float32Array.from(sph.c), radii: Float32Array.from(sph.r), cells: Float32Array.from(sph.cell) };
  const transfer = [centers.buffer, sizes.buffer, spheres.centers.buffer, spheres.radii.buffer, spheres.cells.buffer,
    ...tpl.flatMap((t) => [t.inst.buffer, t.cells.buffer]), ...Object.values(cellData).map((a) => a.data.buffer)];
  return [{ nCells, centers, sizes, cellData, templates: tpl, spheres, fitErr, bbox: [bmin, bmax] }, transfer];
}

// ---------- exaNBody / exaDEM binary dump (.dump) + shapes (.shp) ----------
// Header (SimDumpHeader, v1.x): version u64 | nb_fields u32 | flags[4] | tuple_size u64 | field_size[128] u64 |
//   field names [128][32] | nb_particles u64 | time_step u64 | time f64 | Domain (xform at +80) |
//   optional_offset, table_offset, data_offset, optional_header_size, chunk_count (u64 each).
// Chunk table: { offset u64, size u32, n i32 }. Chunk payload = zlib(compress2) or raw SoA arrays
//   (FieldArrays<8,1,...>: one array per field, each padded to 8 bytes); n < 0 => optional data follows
//   the arrays and 'size' is then the raw size (compressed size = next offset - offset).
function rotate(q, x, y, z) { // q = [w, x, y, z]
  const [w, qx, qy, qz] = q;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + w * tx + (qy * tz - qz * ty), y + w * ty + (qz * tx - qx * tz), z + w * tz + (qx * ty - qy * tx)];
}

async function buildDump(files, shapes) {
  const buf = await readBuffer(files[0]);
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  const u64 = (o) => dv.getUint32(o, true) + dv.getUint32(o + 4, true) * 4294967296;
  const version = u64(0);
  if (version < 1000 || version > 1999) throw new Error('Fichier .dump non reconnu (version ' + version + ')');
  const nf = dv.getUint32(8, true);
  const fsize = [], names = [];
  for (let i = 0; i < nf; i++) {
    fsize.push(u64(24 + 8 * i));
    let e = 1048 + 32 * i; const s0 = e;
    while (e < s0 + 32 && u8[e]) e++;
    names.push(new TextDecoder().decode(u8.subarray(s0, e)));
  }
  const nPart = u64(5144), step = u64(5152), time = dv.getFloat64(5160, true);
  const DOM = 5168;
  const X = []; for (let i = 0; i < 9; i++) X.push(dv.getFloat64(DOM + 80 + 8 * i, true));
  const domainBounds = [0, 1, 2, 3, 4, 5].map((i) => dv.getFloat64(DOM + 8 * i, true));
  let S = 0; // header size: the u64 'optional_offset' (S-40) equals sizeof(header)
  for (let c = 5208; c < Math.min(buf.byteLength, 8192); c += 8) if (u64(c - 40) === c) { S = c; break; }
  if (!S) throw new Error('En-tête de .dump illisible');
  const tabOff = u64(S - 32), nChunk = u64(S - 8);
  const chunks = [];
  for (let i = 0; i < nChunk; i++) chunks.push({ off: u64(tabOff + 16 * i), size: dv.getUint32(tabOff + 16 * i + 8, true), n: dv.getInt32(tabOff + 16 * i + 12, true) });

  const al8 = (x) => (x + 7) & ~7;
  const fields = names.map((nm, i) => ({ nm, size: fsize[i], bytes: new Uint8Array(nPart * fsize[i]) }));
  let base = 0;
  const jobs = [];
  for (let i = 0; i < chunks.length; i++) {
    const { off, size, n } = chunks[i];
    if (n === 0) continue;
    const na = Math.abs(n);
    const raw = fsize.reduce((a, s) => a + al8(na * s), 0);
    const csize = n > 0 ? size : chunks[i + 1].off - off;
    const isRaw = n > 0 ? csize === raw : csize === size;
    const data = u8.subarray(off, off + csize);
    const b0 = base;
    jobs.push((isRaw ? Promise.resolve(data) : inflate(data)).then((rb) => {
      let o = 0;
      for (const f of fields) { f.bytes.set(rb.subarray(o, o + na * f.size), b0 * f.size); o += al8(na * f.size); }
    }));
    base += na;
  }
  await Promise.all(jobs);
  if (base !== nPart) throw new Error(`.dump : ${base} particules lues sur ${nPart}`);

  const F = Object.fromEntries(fields.map((f) => [f.nm, f]));
  const f64 = (f) => new Float64Array(f.bytes.buffer);
  const asNumbers = (f) => {
    const s = f.size, b = f.bytes;
    if (s === 8 && f.nm !== 'id') return f64(f);
    const out = new Float64Array(nPart), v = new DataView(b.buffer);
    for (let i = 0; i < nPart; i++) {
      out[i] = s === 8 ? v.getUint32(8 * i, true) + v.getUint32(8 * i + 4, true) * 4294967296
        : s === 4 ? v.getUint32(4 * i, true) : s === 2 ? v.getUint16(2 * i, true) : b[i];
    }
    return out;
  };
  const rx = f64(F.rx), ry = f64(F.ry), rz = f64(F.rz);
  const orient = F.orient ? f64(F.orient) : null;
  const hom = F.homothety ? f64(F.homothety) : null;
  const typ = F.type ? asNumbers(F.type) : null;
  const rad = F.radius ? f64(F.radius) : null;

  // per-cell data (same naming as the VTU output when possible)
  const cellData = {};
  const vec = (a, b, c) => { const out = new Float64Array(3 * nPart), A = f64(F[a]), B = f64(F[b]), C = f64(F[c]); for (let i = 0; i < nPart; i++) { out[3 * i] = A[i]; out[3 * i + 1] = B[i]; out[3 * i + 2] = C[i]; } return out; };
  const used = new Set(['rx', 'ry', 'rz']);
  for (const [trip, name] of [[['vx', 'vy', 'vz'], 'velocity'], [['fx', 'fy', 'fz'], 'force']]) {
    if (trip.every((k) => F[k] && F[k].size === 8)) { cellData[name] = { data: vec(...trip), ncomp: 3 }; trip.forEach((k) => used.add(k)); }
  }
  for (const f of fields) {
    if (used.has(f.nm)) continue;
    if (f.size % 8 === 0 && f.size > 8) cellData[f.nm] = { data: f64(f), ncomp: f.size / 8 };
    else if (f.size <= 8) cellData[f.nm] = { data: asNumbers(f), ncomp: 1 };
  }

  const centers = new Float32Array(3 * nPart), sizes = new Float32Array(nPart);
  const templates = new Map(), sph = { c: [], r: [], cell: [] };
  const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
  const missing = new Set();
  for (let i = 0; i < nPart; i++) {
    // physical position = xform * grid position
    const px = X[0] * rx[i] + X[1] * ry[i] + X[2] * rz[i];
    const py = X[3] * rx[i] + X[4] * ry[i] + X[5] * rz[i];
    const pz = X[6] * rx[i] + X[7] * ry[i] + X[8] * rz[i];
    const q = orient ? [orient[4 * i], orient[4 * i + 1], orient[4 * i + 2], orient[4 * i + 3]] : [1, 0, 0, 0];
    const h = hom ? hom[i] : 1;
    const t = typ ? typ[i] : 0;
    const sh = shapes[t];
    centers[3 * i] = px; centers[3 * i + 1] = py; centers[3 * i + 2] = pz;
    let size;
    if (!sh) {
      if (shapes.length) missing.add(t);
      const r = rad ? rad[i] : 0.5;
      sph.c.push(px, py, pz); sph.r.push(r); sph.cell.push(i);
      size = r;
    } else if (sh.nf > 0) {
      let T = templates.get(t);
      if (!T) { T = { key: 'shp|' + t + '|' + sh.name, type: t, verts: Float32Array.from(sh.verts), faces: Int32Array.from(sh.faces), r: sh.radius, inst: [], cells: [] }; templates.set(t, T); }
      T.inst.push(px, py, pz, q[1], q[2], q[3], q[0], h);
      T.cells.push(i);
      size = (sh.maxv + sh.radius) * h;
    } else {
      const V = sh.verts, r = (sh.radius > 0 ? sh.radius : (rad ? rad[i] / h : 0.5)) * h;
      for (let j = 0; j < V.length; j += 3) {
        const [vx, vy, vz] = rotate(q, h * V[j], h * V[j + 1], h * V[j + 2]);
        sph.c.push(px + vx, py + vy, pz + vz); sph.r.push(r); sph.cell.push(i);
      }
      size = sh.maxv * h + r;
    }
    sizes[i] = size;
    bmin[0] = Math.min(bmin[0], px - size); bmax[0] = Math.max(bmax[0], px + size);
    bmin[1] = Math.min(bmin[1], py - size); bmax[1] = Math.max(bmax[1], py + size);
    bmin[2] = Math.min(bmin[2], pz - size); bmax[2] = Math.max(bmax[2], pz + size);
  }
  const tpl = [...templates.values()].map((T) => ({ ...T, inst: Float32Array.from(T.inst), cells: Float32Array.from(T.cells) }));
  const spheres = { centers: Float32Array.from(sph.c), radii: Float32Array.from(sph.r), cells: Float32Array.from(sph.cell) };
  const transfer = [centers.buffer, sizes.buffer, spheres.centers.buffer, spheres.radii.buffer, spheres.cells.buffer, ...tpl.flatMap((t) => [t.inst.buffer, t.cells.buffer])];
  return [{
    nCells: nPart, centers, sizes, cellData, templates: tpl, spheres, bbox: [bmin, bmax],
    time, dumpStep: step, xform: X, domainBounds, missingTypes: [...missing], fitErr: 0,
  }, transfer];
}

// ---------- generic polydata (drivers, contacts, obb, interfaces) ----------
async function buildPolyData(files) {
  const parts = [];
  for (const f of files) {
    // file name without the query (?root=…) of server URLs
    const name = typeof f === 'string' ? decodeURIComponent(new URL(f).pathname) : f.name;
    if (/\.stl$/i.test(name)) { parts.push(parseSTL(await readBuffer(f))); continue; }
    const text = await readText(f);
    if (/\.vtk$/i.test(name)) {
      const L = parseLegacyVTK(text);
      parts.push({ points: L.points, polys: L.polys, lines: L.lines, pointData: {} });
    } else {
      const vtk = await parseXMLVTK(text);
      for (const p of vtk.pieces) {
        const cellsToArrays = (sec) => {
          const conn = sec.connectivity?.data, offs = sec.offsets?.data, out = [];
          if (!conn || !offs) return out;
          let s = 0;
          for (let i = 0; i < offs.length; i++) { out.push(Array.from(conn.subarray(s, offs[i]))); s = offs[i]; }
          return out;
        };
        parts.push({
          points: p.points ? Float32Array.from(p.points.data) : new Float32Array(0),
          polys: cellsToArrays(p.Polys), lines: cellsToArrays(p.Lines), pointData: p.pointData,
        });
      }
    }
  }
  let np = 0, nt = 0, nl = 0;
  const fields = {};
  for (const p of parts) {
    np += p.points.length / 3;
    for (const c of p.polys) nt += Math.max(0, c.length - 2);
    for (const c of p.lines) nl += Math.max(0, c.length - 1);
    for (const [k, a] of Object.entries(p.pointData)) fields[k] = a.ncomp;
  }
  const position = new Float32Array(np * 3);
  const tris = new Uint32Array(nt * 3);
  const segs = new Uint32Array(nl * 2);
  const pointData = {};
  for (const [k, nc] of Object.entries(fields)) pointData[k] = { data: new Float32Array(np * nc), ncomp: nc };
  let pb = 0, ti = 0, li = 0;
  for (const p of parts) {
    position.set(p.points, pb * 3);
    for (const [k, a] of Object.entries(p.pointData)) if (pointData[k]) pointData[k].data.set(a.data, pb * a.ncomp);
    for (const c of p.polys) for (let j = 1; j < c.length - 1; j++) { tris[ti++] = pb + c[0]; tris[ti++] = pb + c[j]; tris[ti++] = pb + c[j + 1]; }
    for (const c of p.lines) for (let j = 0; j < c.length - 1; j++) { segs[li++] = pb + c[j]; segs[li++] = pb + c[j + 1]; }
    pb += p.points.length / 3;
  }
  const transfer = [position.buffer, tris.buffer, segs.buffer, ...Object.values(pointData).map((a) => a.data.buffer)];
  return [{ position, tris, segs, pointData }, transfer];
}

// ---------- fluid grid (hippoLBM / exaCoLD rectilinear grids) ----------
async function buildGrid(files, { whole, budget }) {
  const t0 = performance.now();
  const g = await readRectilinear(files, { whole, budget });
  g.ms = Math.round(performance.now() - t0);
  const transfer = [...g.coords.map((c) => c.buffer), ...Object.values(g.fields).map((f) => f.data.buffer)];
  return [g, transfer];
}

self.onmessage = async (ev) => {
  const { id, job, files, shapes } = ev.data;
  try {
    const [result, transfer] = job === 'particles' ? await buildParticles(files)
      : job === 'dump' ? await buildDump(files, shapes)
      : job === 'grid' ? await buildGrid(files, ev.data)
      : await buildPolyData(files);
    self.postMessage({ id, result }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
