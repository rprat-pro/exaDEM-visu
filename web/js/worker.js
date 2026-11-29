// Parsing / geometry building off the main thread.
import { parseXMLVTK, parseLegacyVTK } from './vtk.js';

async function readText(ref) {
  if (typeof ref === 'string') {
    const r = await fetch(ref);
    if (!r.ok) throw new Error(`HTTP ${r.status} : ${ref}`);
    return r.text();
  }
  return ref.text(); // File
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

// ---------- generic polydata (drivers, contacts, obb, interfaces) ----------
async function buildPolyData(files) {
  const parts = [];
  for (const f of files) {
    const text = await readText(f);
    const name = typeof f === 'string' ? f : f.name;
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

self.onmessage = async (ev) => {
  const { id, job, files } = ev.data;
  try {
    const [result, transfer] = job === 'particles' ? await buildParticles(files) : await buildPolyData(files);
    self.postMessage({ id, result }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
