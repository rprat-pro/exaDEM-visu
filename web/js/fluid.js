// Fluid (hippoLBM / exaCoLD rectilinear grid) display: a full LBM grid has millions of nodes, so it is never drawn
// as a whole. What is drawn:
//  - up to three axis-aligned slices, coloured by a field (one texel per kept node), obstacle nodes made transparent;
//  - velocity arrows on those slices, subsampled to a fixed budget;
//  - optionally the whole domain as a volume: the field is quantized into an 8-bit 3D texture and drawn as a stack
//    of semi-transparent planes (perpendicular to the axis that faces the camera most, back to front), so that the
//    particles and drivers occlude it correctly without any extra render pass.
import * as THREE from 'three';
import { lut } from './colormaps.js';

export function fluidFieldOptions(grid) {
  const opts = {};
  for (const [k, f] of Object.entries(grid.fields)) {
    if (f.ncomp === 1) opts[k] = k + ':0';
    else { opts[`|${k}|`] = k + ':mag'; for (let c = 0; c < f.ncomp; c++) opts[`${k} ${'xyz'[c] ?? c}`] = `${k}:${c}`; }
  }
  return opts;
}

/** default field: |U| (velocity) if present, else the first one */
export function defaultFluidField(grid) {
  const v = Object.entries(grid.fields).find(([k, f]) => f.ncomp === 3 && /^(u|v|vel|velocity)$/i.test(k)) || Object.entries(grid.fields).find(([, f]) => f.ncomp === 3);
  return v ? v[0] + ':mag' : Object.keys(grid.fields)[0] + ':0';
}

/** obstacle mask: hippoLBM writes OBST = -1 on fluid nodes */
function obstacleMask(grid) {
  const o = grid.fields.OBST || grid.fields.obst;
  if (!o || o.ncomp !== 1) return null;
  return (i) => o.data[i] !== -1;
}

function scalarGetter(grid, spec) {
  const [name, mode] = spec.split(':');
  const f = grid.fields[name];
  if (!f) return null;
  const d = f.data, nc = f.ncomp;
  if (mode === 'mag') return (i) => { let s = 0; for (let c = 0; c < nc; c++) s += d[i * nc + c] ** 2; return Math.sqrt(s); };
  const c = +mode;
  return (i) => d[i * nc + c];
}

/** min / max of a field over the fluid nodes of the whole grid */
export function fluidRange(grid, spec) {
  const get = scalarGetter(grid, spec), obst = obstacleMask(grid);
  if (!get) return [0, 1];
  const n = grid.dims[0] * grid.dims[1] * grid.dims[2];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    if (obst && obst(i)) continue;
    const v = get(i);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo <= hi ? [lo, hi] : [0, 1];
}

// unit arrow along +Y, from 0 to 1
const ARROW = (() => {
  const shaft = new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8, 1).translate(0, 0.35, 0);
  const head = new THREE.ConeGeometry(0.15, 0.3, 12, 1).translate(0, 0.85, 0);
  const g = new THREE.BufferGeometry();
  const merge = (geos) => {
    const pos = [], nor = [], idx = [];
    let off = 0;
    for (const s of geos) {
      pos.push(...s.attributes.position.array); nor.push(...s.attributes.normal.array);
      for (const i of s.index.array) idx.push(i + off);
      off += s.attributes.position.count;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
  };
  merge([shaft, head]);
  return g;
})();

const VOLUME_VS = `
attribute vec3 uvw;
varying vec3 vUvw;
void main() {
  vUvw = uvw;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const VOLUME_FS = `
precision highp sampler3D;
uniform sampler3D uVol;
uniform sampler2D uLut;
uniform float uThr, uSigmaDelta, uMask;
varying vec3 vUvw;
void main() {
  vec2 s = texture(uVol, vUvw).rg;
  if (uMask > 0.5 && s.g < 0.5) discard;           // obstacle nodes
  float w = clamp((s.r - uThr) / max(1e-3, 1.0 - uThr), 0.0, 1.0);
  float a = 1.0 - exp(-uSigmaDelta * w);            // opacity of one plane (Beer-Lambert)
  if (a < 1e-4) discard;
  gl_FragColor = vec4(texture(uLut, vec2(s.r, 0.5)).rgb, a);
  #include <colorspace_fragment>
}`;

const lutTextures = new Map();
function lutTexture(name) {
  if (!lutTextures.has(name)) {
    const T = lut(name), d = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) d.set([T[3 * i], T[3 * i + 1], T[3 * i + 2], 255], 4 * i);
    const t = new THREE.DataTexture(d, 256, 1, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    lutTextures.set(name, t);
  }
  return lutTextures.get(name);
}

export class FluidView {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.grid = null;
    this.range = [0, 1];
    this.vol = null;      // { key, tex }
    this.stacks = null;   // 6 meshes: axis a, order (front / back)
  }

  setGrid(grid) {
    this.grid = grid;
    if (this.vol) { this.vol.tex.dispose(); this.vol = null; }
  }

  /** 3D texture: R = field normalized to the colour range, G = 1 on fluid nodes, 0 on obstacles */
  volumeTexture(get, lo, hi) {
    const g = this.grid, key = [lo, hi, this.fieldKey].join('|');
    if (this.vol?.key === key) return this.vol.tex;
    if (this.vol) this.vol.tex.dispose();
    const [nx, ny, nz] = g.dims, n = nx * ny * nz, d = new Uint8Array(2 * n), span = hi - lo || 1;
    const obst = obstacleMask(g);
    for (let i = 0; i < n; i++) {
      d[2 * i] = Math.max(0, Math.min(255, Math.round(255 * (get(i) - lo) / span)));
      d[2 * i + 1] = obst && obst(i) ? 0 : 255;
    }
    const tex = new THREE.Data3DTexture(d, nx, ny, nz);
    tex.format = THREE.RGFormat; tex.type = THREE.UnsignedByteType;
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.unpackAlignment = 1; tex.needsUpdate = true;
    this.vol = { key, tex };
    return tex;
  }

  /** stack of planes along each axis, in both orders */
  buildStacks(o, tex) {
    const g = this.grid, X = g.coords, ext = [0, 1, 2].map((a) => X[a][g.dims[a] - 1] - X[a][0]);
    // density = optical thickness of the thinnest dimension of the domain for the top of the colour range
    // (opacity 1 - exp(-density) through it)
    const sigma = o.volumeDensity / Math.min(...ext);
    const mat = (N, a) => new THREE.ShaderMaterial({
      vertexShader: VOLUME_VS, fragmentShader: VOLUME_FS,
      uniforms: {
        uVol: { value: tex }, uLut: { value: lutTexture(o.colormap) }, uThr: { value: o.volumeThreshold },
        uSigmaDelta: { value: (sigma * ext[a]) / N }, uMask: { value: o.hideObstacles ? 1 : 0 },
      },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.stacks = [];
    for (let a = 0; a < 3; a++) {
      const [ua, va] = [[1, 2], [0, 2], [0, 1]][a];
      const n = g.dims, N = Math.min(512, Math.max(2, 2 * n[a]));
      const tc = (b, f) => (0.5 + f * (n[b] - 1)) / n[b]; // fraction between first / last node -> texel centre
      const pos = [], uvw = [], fw = [], bw = [];
      for (let k = 0; k < N; k++) {
        const f = k / (N - 1), c = X[a][0] + f * ext[a];
        for (const [fu, fv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
          const p = [0, 0, 0], t = [0, 0, 0];
          p[a] = c; p[ua] = X[ua][0] + fu * ext[ua]; p[va] = X[va][0] + fv * ext[va];
          t[a] = tc(a, f); t[ua] = tc(ua, fu); t[va] = tc(va, fv);
          pos.push(...p); uvw.push(...t);
        }
        const q = 4 * k;
        fw.push(q, q + 1, q + 2, q, q + 2, q + 3);
      }
      for (let k = N - 1; k >= 0; k--) { const q = 4 * k; bw.push(q, q + 1, q + 2, q, q + 2, q + 3); }
      const P = new THREE.Float32BufferAttribute(pos, 3), T = new THREE.Float32BufferAttribute(uvw, 3);
      for (const idx of [fw, bw]) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', P); geo.setAttribute('uvw', T); geo.setIndex(idx);
        const m = new THREE.Mesh(geo, mat(N, a));
        m.renderOrder = 2; m.frustumCulled = false; m.visible = false;
        this.group.add(m);
        this.stacks.push(m);
      }
    }
  }

  /** before each render: show the stack facing the camera, drawn back to front */
  orient(camera) {
    if (!this.stacks || !this.group.visible) return;
    const g = this.grid, c = [0, 1, 2].map((a) => (g.coords[a][0] + g.coords[a][g.dims[a] - 1]) / 2);
    this.group.updateWorldMatrix(true, false);
    const cam = this.group.worldToLocal(camera.getWorldPosition(new THREE.Vector3())).toArray();
    const d = c.map((v, a) => v - cam[a]), ext = [0, 1, 2].map((a) => g.coords[a][g.dims[a] - 1] - g.coords[a][0]);
    // axis along which the view is the most aligned (relative to the domain size)
    let best = 0;
    for (let a = 1; a < 3; a++) if (Math.abs(d[a]) / ext[a] > Math.abs(d[best]) / ext[best]) best = a;
    // looking towards +axis: the far planes have high coordinates -> draw from high to low (reverse order)
    const sel = 2 * best + (d[best] > 0 ? 1 : 0);
    this.stacks.forEach((m, i) => (m.visible = i === sel));
  }

  clear() {
    this.stacks = null;
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      o.geometry?.dispose?.();
      if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
    }
  }

  /**
   * o: { visible, field, colormap, autoRange, min, max, slices: [{on, pos}] x3, opacity, hideObstacles,
   *      arrows, arrowCount, arrowScale, arrowColor }
   */
  rebuild(o) {
    this.clear();
    const g = this.grid;
    this.group.visible = !!o.visible;
    if (!g || !o.visible) return;
    const get = scalarGetter(g, o.field);
    if (!get) return;
    this.range = o.autoRange ? fluidRange(g, o.field) : [o.min, o.max];
    const [lo, hi] = this.range, span = hi - lo || 1;
    const T = lut(o.colormap);
    const obst = o.hideObstacles ? obstacleMask(g) : null;
    const [nx, ny, nz] = g.dims, X = g.coords;
    const idx = (i, j, k) => (k * ny + j) * nx + i;
    const on = o.slices.filter((s) => s.on).length;
    const U = g.fields.U || Object.values(g.fields).find((f) => f.ncomp === 3);
    this.fieldKey = o.field;

    if (o.volume) this.buildStacks(o, this.volumeTexture(get, lo, hi));

    o.slices.forEach((s, a) => {
      if (!s.on) return;
      const n = g.dims[a], at = Math.round(s.pos * (n - 1));
      const [ua, va] = [[1, 2], [0, 2], [0, 1]][a];
      const nu = g.dims[ua], nv = g.dims[va];
      const node = (u, v) => { const ijk = [0, 0, 0]; ijk[a] = at; ijk[ua] = u; ijk[va] = v; return idx(...ijk); };
      // ---- coloured slice
      const tex = new Uint8Array(nu * nv * 4);
      for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
        const i = node(u, v), t = 4 * (v * nu + u);
        if (obst && obst(i)) { tex[t + 3] = 0; continue; }
        const k = 3 * Math.max(0, Math.min(255, Math.round(255 * (get(i) - lo) / span)));
        tex[t] = T[k]; tex[t + 1] = T[k + 1]; tex[t + 2] = T[k + 2]; tex[t + 3] = 255;
      }
      const map = new THREE.DataTexture(tex, nu, nv, THREE.RGBAFormat);
      map.colorSpace = THREE.SRGBColorSpace;
      map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearFilter;
      map.needsUpdate = true;
      // quad through the first / last node centres (texel centres)
      const c = X[a][at], u0 = X[ua][0], u1 = X[ua][nu - 1], v0 = X[va][0], v1 = X[va][nv - 1];
      const P = (u, v) => { const p = [0, 0, 0]; p[a] = c; p[ua] = u; p[va] = v; return p; };
      const du = 0.5 / nu, dv = 0.5 / nv;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...P(u0, v0), ...P(u1, v0), ...P(u1, v1), ...P(u0, v1)], 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([du, dv, 1 - du, dv, 1 - du, 1 - dv, du, 1 - dv], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      const mat = new THREE.MeshBasicMaterial({
        map, side: THREE.DoubleSide, transparent: o.opacity < 1, opacity: o.opacity, alphaTest: 0.5, depthWrite: o.opacity >= 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 1;
      this.group.add(mesh);

      // ---- arrows on the slice
      if (!o.arrows || !U) return;
      const budget = Math.max(1, Math.floor(o.arrowCount / on));
      const step = Math.max(1, Math.ceil(Math.sqrt((nu * nv) / budget)));
      const spacing = step * Math.min((u1 - u0) / Math.max(1, nu - 1), (v1 - v0) / Math.max(1, nv - 1));
      const pts = [], solid = obstacleMask(g);
      let vmax = 0;
      for (let v = Math.floor(step / 2); v < nv; v += step) for (let u = Math.floor(step / 2); u < nu; u += step) {
        const i = node(u, v);
        if (solid?.(i)) continue;
        const ux = U.data[3 * i], uy = U.data[3 * i + 1], uz = U.data[3 * i + 2], m = Math.hypot(ux, uy, uz);
        if (!(m > 0)) continue;
        vmax = Math.max(vmax, m);
        pts.push(i, ux, uy, uz, m, u, v);
      }
      if (!pts.length) return;
      const count = pts.length / 7;
      const inst = new THREE.InstancedMesh(ARROW, new THREE.MeshStandardMaterial({ color: o.arrowColor, roughness: 0.5 }), count);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), dir = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3();
      let na = 0;
      for (let p = 0; p < pts.length; p += 7) {
        const m = pts[p + 4];
        if (m < vmax * 0.02) continue; // nearly still fluid: no arrow
        const len = o.arrowScale * spacing * (m / vmax);
        dir.set(pts[p + 1], pts[p + 2], pts[p + 3]).divideScalar(m);
        q.setFromUnitVectors(Y, dir);
        const pp = P(X[ua][pts[p + 5]], X[va][pts[p + 6]]);
        pos.set(pp[0], pp[1], pp[2]);
        inst.setMatrixAt(na++, M.compose(pos, q, sc.set(len, len, len)));
      }
      inst.count = na;
      inst.instanceMatrix.needsUpdate = true;
      this.group.add(inst);
    });
  }
}
