// Rendering of exaDEM particles:
//  - polyhedral shapes: one rounded (Minkowski sum polyhedron + sphere) template per shape,
//    drawn with an InstancedMesh (position / orientation / scale per particle)
//  - spheres & sphere clusters: ray-cast sphere impostors (one quad per sphere)
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';

export const uniforms = {
  uEdges: { value: 1 },
  uEdgeWidth: { value: 1 },
  uEdgeColor: { value: new THREE.Color(0x0b0b0e) },
  uSel: { value: -1 },
  uHover: { value: -1 },
};
const sphereUniforms = {
  uPick: { value: 0 },
  uHead: { value: 1 },
  uUp: { value: new THREE.Vector3(0, 1, 0) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
};

// ---------------------------------------------------------------- materials
export const polyMaterial = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05 });
polyMaterial.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, uniforms);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 bary;\nattribute float cellIdx;\nvarying vec3 vBary;\nvarying float vCell;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBary = bary; vCell = cellIdx;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vBary;\nvarying float vCell;\nuniform float uEdges, uEdgeWidth, uSel, uHover;\nuniform vec3 uEdgeColor;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      if (uEdges > 0.5) {
        vec3 d = max(fwidth(vBary), vec3(1e-6));
        vec3 a = smoothstep(vec3(0.0), d * uEdgeWidth, vBary);
        float e = min(min(a.x, a.y), a.z);
        diffuseColor.rgb = mix(uEdgeColor, diffuseColor.rgb, e);
      }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (abs(vCell - uSel) < 0.5) totalEmissiveRadiance += vec3(0.55, 0.08, 0.45);
      else if (abs(vCell - uHover) < 0.5) totalEmissiveRadiance += vec3(0.10);`);
};

const PICK_ENCODE = `
  vec4 encodeId(float cell) {
    float id = cell + 1.0;
    return vec4(mod(id, 256.0), mod(floor(id / 256.0), 256.0), mod(floor(id / 65536.0), 256.0), 255.0) / 255.0;
  }`;

export const pickMaterial = new THREE.ShaderMaterial({
  clipping: true,
  vertexShader: `
    #include <common>
    #include <clipping_planes_pars_vertex>
    attribute float cellIdx; varying float vCell;
    void main() { vCell = cellIdx;
      #include <begin_vertex>
      #include <project_vertex>
      #include <clipping_planes_vertex>
    }`,
  fragmentShader: `
    #include <clipping_planes_pars_fragment>
    varying float vCell;
    ${PICK_ENCODE}
    void main() {
      #include <clipping_planes_fragment>
      gl_FragColor = encodeId(vCell);
    }`,
});

export const sphereMaterial = new THREE.ShaderMaterial({
  clipping: true,
  uniforms: { ...uniforms, ...sphereUniforms },
  vertexShader: `
    #include <common>
    #include <clipping_planes_pars_vertex>
    attribute vec3 iCenter; attribute float iRadius; attribute float iCell; attribute vec3 iColor;
    varying vec3 vC; varying vec3 vP; varying float vR; varying float vCell; varying vec3 vColor;
    void main() {
      vec4 cv = modelViewMatrix * vec4(iCenter, 1.0);
      float r = iRadius;
      float d = length(cv.xyz);
      float k = d > r * 1.02 ? 1.6 * d / sqrt(d * d - r * r) : 0.0;  // quad large enough for the silhouette
      vec4 mvPosition = vec4(cv.xyz + vec3(position.xy * r * k, 0.0), 1.0);
      vC = cv.xyz; vP = mvPosition.xyz; vR = r; vCell = iCell; vColor = iColor;
      gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
      #if NUM_CLIPPING_PLANES > 0
        vClipPosition = - cv.xyz; // clip whole spheres by their center
      #endif
    }`,
  fragmentShader: `
    #include <common>
    #include <clipping_planes_pars_fragment>
    uniform mat4 projectionMatrix;
    uniform float uSel, uHover, uPick, uHead;
    uniform vec3 uUp, uSunDir;
    varying vec3 vC; varying vec3 vP; varying float vR; varying float vCell; varying vec3 vColor;
    ${PICK_ENCODE}
    void main() {
      #include <clipping_planes_fragment>
      vec3 D = normalize(vP);
      float b = dot(D, vC);
      float disc = b * b - (dot(vC, vC) - vR * vR);
      if (disc < 0.0) discard;
      vec3 P = D * (b - sqrt(disc));
      vec3 N = normalize(P - vC);
      vec4 clip = projectionMatrix * vec4(P, 1.0);
      gl_FragDepth = 0.5 * clip.z / clip.w + 0.5;
      if (uPick > 0.5) { gl_FragColor = encodeId(vCell); return; }
      vec3 sky = vec3(0.74, 0.80, 1.0), ground = vec3(0.045, 0.035, 0.022);
      vec3 light = mix(ground, sky, 0.5 + 0.5 * dot(N, uUp)) * 0.35
                 + vec3(1.0) * max(dot(N, uSunDir), 0.0) * 0.38
                 + vec3(1.0, 0.92, 0.84) * uHead * max(dot(N, -D), 0.0) * 0.38;
      vec3 col = vColor * light;
      vec3 H = normalize(uSunDir - D);
      col += 0.06 * pow(max(dot(N, H), 0.0), 40.0);
      if (abs(vCell - uSel) < 0.5) col += vec3(0.55, 0.08, 0.45);
      else if (abs(vCell - uHover) < 0.5) col += vec3(0.10);
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
});

export function setClipping(planes) {
  for (const m of [polyMaterial, pickMaterial, sphereMaterial]) { m.clippingPlanes = planes; m.needsUpdate = true; }
}

/** per-frame lighting uniforms of the impostors (view space) */
export function updateSphereLighting(camera, sunWorldDir, headlampOn) {
  const R = new THREE.Matrix3().setFromMatrix4(camera.matrixWorldInverse);
  sphereUniforms.uUp.value.set(0, 1, 0).applyMatrix3(R).normalize();
  sphereUniforms.uSunDir.value.copy(sunWorldDir).applyMatrix3(R).normalize();
  sphereUniforms.uHead.value = headlampOn ? 1 : 0;
}

// ---------------------------------------------------------------- template geometry
function icoDirs(level) {
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    .map((p) => new THREE.Vector3(...p).normalize());
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let l = 0; l < level; l++) {
    const cache = new Map();
    const mid = (a, b) => {
      const k = a < b ? a * 1e6 + b : b * 1e6 + a;
      if (!cache.has(k)) { v.push(v[a].clone().add(v[b]).normalize()); cache.set(k, v.length - 1); }
      return cache.get(k);
    };
    const nf = [];
    for (const [a, b, c] of f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    f = nf;
  }
  return v;
}
const ICO = [icoDirs(0), icoDirs(1)]; // 12, 42 directions

function parseFaces(T) {
  const faces = [];
  for (let p = 0; p < T.faces.length;) { const n = T.faces[p++]; if (n >= 3) faces.push(Array.from(T.faces.subarray(p, p + n))); p += n; }
  return faces;
}

/** Flat polyhedron (no rounding), with barycentric attribute to draw polygon edges. */
function flatGeometry(V, faces, normals) {
  const pos = [], nrm = [], bary = [];
  faces.forEach((f, fi) => {
    const n = f.length, N = normals[fi];
    for (let j = 1; j < n - 1; j++) {
      const hideA = j === 1 ? 0 : 1, hideB = j + 1 === n - 1 ? 0 : 1;
      for (const [vi, b] of [[f[0], [1, hideB, hideA]], [f[j], [0, 1 + hideB, hideA]], [f[j + 1], [0, hideB, 1 + hideA]]]) {
        pos.push(V[vi].x, V[vi].y, V[vi].z); nrm.push(N.x, N.y, N.z); bary.push(...b);
      }
    }
  });
  return makeGeom(pos, nrm, bary);
}

function makeGeom(pos, nrm, bary) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('bary', new THREE.BufferAttribute(new Uint8Array(bary), 3, false));
  return g;
}

/**
 * Rounded convex polyhedron = convex hull of { v_i + r d } for directions d in the normal cone of v_i.
 * The normal at each hull point is exactly d (smooth shading), faces get exact flat normals.
 */
function roundedGeometry(V, faces, normals, r) {
  const pts = [], nrmOf = new Map();
  const add = (v, d) => { const p = v.clone().addScaledVector(d, r); nrmOf.set(p, d); pts.push(p); };
  // flat faces
  faces.forEach((f, fi) => f.forEach((vi) => add(V[vi], normals[fi])));
  // edges: arcs between the normals of the two adjacent faces
  const edges = new Map();
  faces.forEach((f, fi) => f.forEach((a, j) => {
    const b = f[(j + 1) % f.length], k = a < b ? a + '_' + b : b + '_' + a;
    if (!edges.has(k)) edges.set(k, { a, b, n: [] });
    edges.get(k).n.push(normals[fi]);
  }));
  for (const { a, b, n } of edges.values()) {
    if (n.length < 2) continue;
    const ang = n[0].angleTo(n[1]);
    const K = Math.max(1, Math.ceil(ang / (Math.PI / 8)));
    for (let k = 1; k < K; k++) {
      const d = slerp(n[0], n[1], k / K);
      add(V[a], d); add(V[b], d);
    }
  }
  // vertices: sphere directions for which the vertex is a support point
  const dirs = ICO[V.length > 24 ? 0 : 1];
  const size = Math.max(...V.map((v) => v.length())) || 1;
  for (const d of dirs) {
    let best = -Infinity;
    for (const v of V) best = Math.max(best, v.dot(d));
    for (const v of V) if (v.dot(d) > best - 1e-7 * size) add(v, d);
  }
  const hull = new ConvexHull().setFromPoints(pts);
  const pos = [], nrm = [], bary = [];
  for (const face of hull.faces) {
    let e = face.edge;
    do {
      const p = e.head().point, n = nrmOf.get(p) || face.normal;
      pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z); bary.push(9, 9, 9);
      e = e.next;
    } while (e !== face.edge);
  }
  return makeGeom(pos, nrm, bary);
}

function slerp(a, b, t) {
  const ang = a.angleTo(b);
  if (ang < 1e-6) return a.clone();
  const s = Math.sin(ang);
  return a.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(b, Math.sin(t * ang) / s).normalize();
}

export function templateGeometry(T, rounded = true) {
  const V = [];
  for (let i = 0; i < T.verts.length; i += 3) V.push(new THREE.Vector3(T.verts[i], T.verts[i + 1], T.verts[i + 2]));
  const faces = parseFaces(T);
  const size = Math.max(...V.map((v) => v.length())) || 1;
  const normals = faces.map((f) => {
    const n = new THREE.Vector3(), c = new THREE.Vector3();
    f.forEach((a, j) => {
      const p = V[a], q = V[f[(j + 1) % f.length]];
      n.x += (p.y - q.y) * (p.z + q.z); n.y += (p.z - q.z) * (p.x + q.x); n.z += (p.x - q.x) * (p.y + q.y);
      c.add(p);
    });
    n.normalize();
    if (n.dot(c) < 0) { n.negate(); f.reverse(); }
    return n;
  });
  const convex = faces.every((f, fi) => V.every((v) => normals[fi].dot(v.clone().sub(V[f[0]])) < 1e-4 * size));
  if (!rounded || T.r <= 1e-6 * size || !convex) return flatGeometry(V, faces, normals);
  try { return roundedGeometry(V, faces, normals, T.r); } catch (e) { console.warn('hull failed', e); return flatGeometry(V, faces, normals); }
}

// ---------------------------------------------------------------- per-frame objects
const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);

/** Builds the THREE objects of a frame. Template geometries are cached by template key + vertex hash. */
export function buildParticleObjects(data, geomCache, rounded) {
  const group = new THREE.Group();
  const parts = [];
  let nTris = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  for (const T of data.templates) {
    const ck = T.key + '|' + rounded + '|' + Array.from(T.verts.subarray(0, 9), (x) => x.toFixed(5)).join(',') + '|' + T.r.toFixed(6);
    let tg = geomCache.get(ck);
    if (!tg) { tg = templateGeometry(T, rounded); geomCache.set(ck, tg); if (geomCache.size > 64) geomCache.delete(geomCache.keys().next().value); }
    const g = new THREE.InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'bary']) g.setAttribute(name, tg.attributes[name]);
    g.setAttribute('cellIdx', new THREE.InstancedBufferAttribute(T.cells, 1));
    const m = T.cells.length;
    const mesh = new THREE.InstancedMesh(g, polyMaterial, m);
    const I = T.inst, arr = mesh.instanceMatrix.array;
    for (let k = 0; k < m; k++) {
      const o = 8 * k;
      p.set(I[o], I[o + 1], I[o + 2]); q.set(I[o + 3], I[o + 4], I[o + 5], I[o + 6]); s.setScalar(I[o + 7]);
      m4.compose(p, q, s).toArray(arr, 16 * k);
    }
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * m), 3);
    mesh.frustumCulled = false;
    mesh.layers.enable(1);
    group.add(mesh);
    parts.push({ mesh, cells: T.cells, colors: mesh.instanceColor });
    nTris += m * tg.attributes.position.count / 3;
  }
  const S = data.spheres;
  let sphereMesh = null;
  if (S.radii.length) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(QUAD, 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iCenter', new THREE.InstancedBufferAttribute(S.centers, 3));
    g.setAttribute('iRadius', new THREE.InstancedBufferAttribute(S.radii, 1));
    g.setAttribute('iCell', new THREE.InstancedBufferAttribute(S.cells, 1));
    const col = new THREE.InstancedBufferAttribute(new Float32Array(3 * S.radii.length), 3);
    g.setAttribute('iColor', col);
    g.instanceCount = S.radii.length;
    sphereMesh = new THREE.Mesh(g, sphereMaterial);
    sphereMesh.frustumCulled = false;
    sphereMesh.layers.enable(1);
    group.add(sphereMesh);
    parts.push({ mesh: sphereMesh, cells: S.cells, colors: col });
  }
  return { group, parts, sphereMesh, nTris, nSpheres: S.radii.length };
}

/** rgb: Float32Array (linear) of 3 * nCells */
export function applyColors(obj, rgb) {
  for (const { cells, colors } of obj.parts) {
    const a = colors.array;
    for (let k = 0, n = cells.length; k < n; k++) { const c = 3 * cells[k]; a[3 * k] = rgb[c]; a[3 * k + 1] = rgb[c + 1]; a[3 * k + 2] = rgb[c + 2]; }
    colors.needsUpdate = true;
  }
}

export function setPickMode(obj, on) {
  for (const { mesh } of obj.parts) if (mesh !== obj.sphereMesh) mesh.material = on ? pickMaterial : polyMaterial;
  sphereUniforms.uPick.value = on ? 1 : 0;
}

export function disposeParticleObjects(obj) {
  for (const { mesh } of obj.parts) {
    // template attributes are shared through the cache: only drop the per-instance buffers
    mesh.geometry.dispose();
    if (mesh.dispose) mesh.dispose();
  }
}
