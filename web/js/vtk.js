// Minimal VTK readers for exaDEM outputs.
//  - XML VTK files (.vtu / .vtp), ascii or binary (raw or zlib-compressed), UInt32/UInt64 headers
//  - Parallel wrappers (.pvtu / .pvtp): only the <Piece Source="..."> list is used
//  - Legacy ASCII .vtk POLYDATA (driver files)
// Pure functions, usable from a Web Worker.

const TYPED = {
  Int8: Int8Array, UInt8: Uint8Array, Int16: Int16Array, UInt16: Uint16Array,
  Int32: Int32Array, UInt32: Uint32Array, Float32: Float32Array, Float64: Float64Array,
  Int64: 'i64', UInt64: 'u64',
};

function attr(tag, name) {
  const m = tag.match(new RegExp('\\b' + name + '\\s*=\\s*"([^"]*)"'));
  return m ? m[1] : null;
}

/** Piece sources listed in a .pvtu/.pvtp file (paths relative to that file). */
export function parseParallelSources(text) {
  const out = [];
  const re = /<Piece\b[^>]*\bSource\s*=\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(text))) out.push(m[1]);
  return out;
}

function b64ToBytes(s) {
  // tolerate malformed padding (some exaDEM .vtp writers emit e.g. "AAE==")
  if (s.length % 4 || /=[^=]/.test(s)) {
    s = s.replace(/=+$/, '');
    if (s.length % 4 === 1) s = s.slice(0, -1);
    s += '='.repeat((4 - (s.length % 4)) % 4);
  }
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const bin = atob(s);
  const n = bin.length;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function readUInts(bytes, count, size) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = size === 8
      ? dv.getUint32(i * 8, true) + dv.getUint32(i * 8 + 4, true) * 4294967296
      : dv.getUint32(i * 4, true);
  }
  return out;
}

/** Converts raw little-endian bytes to a typed array. 64-bit integers become Float64Array. */
function bytesToTyped(bytes, type) {
  const C = TYPED[type];
  if (!C) throw new Error('Type VTK non supporté : ' + type);
  // copy to get an aligned buffer
  const buf = bytes.byteOffset % 8 === 0 ? bytes : bytes.slice();
  if (C === 'i64' || C === 'u64') {
    const n = buf.byteLength / 8;
    const w = new Int32Array(buf.buffer, buf.byteOffset, n * 2);
    const out = new Float64Array(n);
    if (C === 'i64') for (let i = 0; i < n; i++) out[i] = (w[2 * i] >>> 0) + w[2 * i + 1] * 4294967296;
    else for (let i = 0; i < n; i++) out[i] = (w[2 * i] >>> 0) + (w[2 * i + 1] >>> 0) * 4294967296;
    return out;
  }
  return new C(buf.buffer, buf.byteOffset, buf.byteLength / C.BYTES_PER_ELEMENT);
}

function asciiToTyped(content, type) {
  const toks = content.trim().split(/\s+/);
  const n = toks[0] === '' ? 0 : toks.length;
  const C = TYPED[type];
  const out = (C === 'i64' || C === 'u64') ? new Float64Array(n) : new C(n);
  for (let i = 0; i < n; i++) out[i] = +toks[i];
  return out;
}

async function decodeDataArray(tag, content, file) {
  const type = attr(tag, 'type');
  const format = attr(tag, 'format') || 'ascii';
  if (format === 'ascii') return asciiToTyped(content, type);
  if (format === 'appended') throw new Error('Format VTK "appended" non supporté');
  const s = content.replace(/\s+/g, '');
  const hsize = file.headerType === 'UInt32' ? 4 : 8;
  if (!file.compressed) {
    // header may be base64-encoded together with the data or on its own (then it ends with '=')
    const hc = Math.ceil(hsize / 3) * 4;
    if (s.slice(0, hc).includes('=')) {
      const nbytes = readUInts(b64ToBytes(s.slice(0, hc)), 1, hsize)[0];
      return bytesToTyped(b64ToBytes(s.slice(hc)).subarray(0, nbytes), type);
    }
    const bytes = b64ToBytes(s);
    const nbytes = readUInts(bytes, 1, hsize)[0];
    return bytesToTyped(bytes.subarray(hsize, hsize + nbytes), type);
  }
  // compressed: header [nblocks, blockSize, lastBlockSize, compSize_0..n-1] base64-encoded on its own
  const first = b64ToBytes(s.slice(0, Math.ceil((3 * hsize) / 3) * 4));
  const nb = readUInts(first, 1, hsize)[0];
  const hlen = (3 + nb) * hsize;
  const hchars = Math.ceil(hlen / 3) * 4;
  const header = readUInts(b64ToBytes(s.slice(0, hchars)), 3 + nb, hsize);
  const data = b64ToBytes(s.slice(hchars));
  const blockSize = header[1];
  const lastSize = header[2] || blockSize;
  const total = nb === 0 ? 0 : blockSize * (nb - 1) + lastSize;
  const out = new Uint8Array(total);
  const jobs = [];
  let off = 0;
  for (let b = 0; b < nb; b++) {
    const csize = header[3 + b];
    const chunk = data.subarray(off, off + csize);
    const dst = b * blockSize;
    jobs.push(inflate(chunk).then((u) => out.set(u, dst)));
    off += csize;
  }
  await Promise.all(jobs);
  return bytesToTyped(out, type);
}

const SECTIONS = new Set(['PointData', 'CellData', 'Points', 'Cells', 'Lines', 'Polys', 'Verts', 'Strips']);

/**
 * Parses a serial XML VTK file (.vtu / .vtp).
 * Returns { kind, pieces: [{ nPoints, nCells, points, pointData, cellData, Cells, Lines, Polys, Verts }] }
 * where each section is { name: { data, ncomp } } (points: { data, ncomp }).
 */
export async function parseXMLVTK(text) {
  const head = text.slice(0, 2000).match(/<VTKFile\b[^>]*>/);
  if (!head) throw new Error('Fichier VTK XML invalide');
  const file = {
    kind: attr(head[0], 'type'),
    compressed: !!attr(head[0], 'compressor'),
    headerType: attr(head[0], 'header_type') || 'UInt32',
  };
  if (attr(head[0], 'byte_order') === 'BigEndian') throw new Error('BigEndian non supporté');
  const pieces = [];
  let piece = null;
  let section = null;
  const re = /<(\/?)([A-Za-z]+)\b([^>]*?)(\/?)>/g;
  let m;
  const jobs = [];
  while ((m = re.exec(text))) {
    const [full, close, name, , selfClose] = m;
    if (name === 'Piece' && !close) {
      piece = {
        nPoints: +(attr(full, 'NumberOfPoints') || 0),
        nCells: +(attr(full, 'NumberOfCells') || 0),
        nLines: +(attr(full, 'NumberOfLines') || 0),
        nPolys: +(attr(full, 'NumberOfPolys') || 0),
        pointData: {}, cellData: {}, points: null,
        Cells: {}, Lines: {}, Polys: {}, Verts: {}, Strips: {},
      };
      pieces.push(piece);
    } else if (SECTIONS.has(name)) {
      section = close || selfClose ? null : name;
    } else if (name === 'DataArray' && !close && !selfClose) {
      const end = text.indexOf('</DataArray>', re.lastIndex);
      if (end < 0) throw new Error('DataArray non terminé');
      const content = text.slice(re.lastIndex, end);
      re.lastIndex = end + 12;
      if (!piece || !section) continue;
      const ncomp = +(attr(full, 'NumberOfComponents') || 1);
      const arrName = attr(full, 'Name') || '';
      const p = piece, sec = section;
      jobs.push(decodeDataArray(full, content, file).then((data) => {
        const entry = { data, ncomp };
        if (sec === 'Points') p.points = entry;
        else if (sec === 'PointData') p.pointData[arrName] = entry;
        else if (sec === 'CellData') p.cellData[arrName] = entry;
        else p[sec][arrName] = entry;
      }));
    }
  }
  await Promise.all(jobs);
  return { kind: file.kind, pieces };
}

/** Legacy ASCII VTK (POLYDATA): POINTS, POLYGONS, LINES, TRIANGLE_STRIPS. */
export function parseLegacyVTK(text) {
  const lines = text.split('\n');
  if (!/ASCII/i.test(lines[2] || '')) throw new Error('VTK legacy binaire non supporté');
  const toks = lines.slice(3).join(' ').trim().split(/\s+/);
  let i = 0;
  const res = { points: null, polys: [], lines: [] };
  const readCells = (n, size) => {
    const out = [];
    for (let c = 0; c < n; c++) {
      const k = +toks[i++];
      const cell = new Array(k);
      for (let j = 0; j < k; j++) cell[j] = +toks[i++];
      out.push(cell);
    }
    return out;
  };
  while (i < toks.length) {
    const kw = toks[i++].toUpperCase();
    if (kw === 'DATASET') { i++; }
    else if (kw === 'POINTS') {
      const n = +toks[i++]; i++;
      const p = new Float32Array(3 * n);
      for (let j = 0; j < 3 * n; j++) p[j] = +toks[i++];
      res.points = p;
    } else if (kw === 'POLYGONS' || kw === 'TRIANGLE_STRIPS') {
      const n = +toks[i++]; const size = +toks[i++];
      const cells = readCells(n, size);
      if (kw === 'POLYGONS') res.polys.push(...cells);
      else for (const s of cells) for (let j = 2; j < s.length; j++) res.polys.push(j % 2 ? [s[j - 1], s[j - 2], s[j]] : [s[j - 2], s[j - 1], s[j]]);
    } else if (kw === 'LINES') {
      const n = +toks[i++]; const size = +toks[i++];
      res.lines.push(...readCells(n, size));
    } else if (kw === 'VERTICES') {
      const n = +toks[i++]; i++; readCells(n);
    } else {
      break; // POINT_DATA / CELL_DATA etc. : ignorés
    }
  }
  return res;
}
