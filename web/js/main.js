import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { ServerSource, LocalSource, findSeries, dirname, normalize } from './sources.js';
import { parseParallelSources } from './vtk.js';
import { parseShapes } from './shapes.js';
import { COLORMAPS, lut, categorical, gradientCSS } from './colormaps.js';
import { Compositor, LiveRecorder, exportMovie, canExportMP4, download, GIF_MAX_FPS } from './film.js';
import { FluidView, fluidFieldOptions, defaultFluidField } from './fluid.js';
import { uniforms, setClipping, buildParticleObjects, applyColors, setPickMode, disposeParticleObjects, updateSphereLighting } from './particles.js';

const $ = (id) => document.getElementById(id);

// ============================================================ renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.localClippingEnabled = true;
document.body.prepend(renderer.domElement);

const BG = new THREE.Color('#15171d');
const isLightBackground = () => BG.getHSL({}).l > 0.5;

/** background colour: scene, fog, grid contrast, HUD text colours (body.light) */
function applyBackground() {
  BG.set(S.background);
  try { localStorage.setItem('exadem.background', S.background); } catch { /* private mode */ }
  if (scene.fog) scene.fog.color.copy(BG);
  const light = isLightBackground();
  document.body.classList.toggle('light', light);
  document.body.style.background = S.background;
  if (grid) {
    // grid lines slightly darker (light background) or lighter (dark background) than the background
    const c1 = BG.clone().offsetHSL(0, 0, light ? -0.28 : 0.2), c2 = BG.clone().offsetHSL(0, 0, light ? -0.14 : 0.08);
    const g2 = new THREE.GridHelper(grid.userData.diag * 3, 60, c1, c2);
    grid.geometry.dispose();
    grid.geometry = g2.geometry;
    g2.material.dispose();
  }
}
const scene = new THREE.Scene();
scene.background = BG;
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.01, 1000);
scene.add(camera);

const world = new THREE.Group();          // data coordinates -> three.js (Y up)
scene.add(world);
const layerGroup = new THREE.Group();
world.add(layerGroup);

scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3226, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(0.4, 1, 0.3);
scene.add(sun);
const headlamp = new THREE.PointLight(0xfff2dd, 1.2, 0, 0);
camera.add(headlamp);

let grid = null;

// ============================================================ settings
const S = {
  upAxis: 'Z',
  field: 'type:0',
  colormap: 'catégories',
  autoRange: true,
  rangeMin: 0,
  rangeMax: 1,
  edges: true,
  rounded: true,
  edgeWidth: 1.0,
  headlamp: true,
  fog: false,
  grid: true,
  background: (() => { try { return localStorage.getItem('exadem.background') || '#15171d'; } catch { return '#15171d'; } })(),
  clip: false,
  clipAxis: 'x',
  clipPos: 0,
  clipFlip: false,
  fps: 8,
  loop: true,
  cacheFrames: 8,
  particleSource: '',
  shapeFile: '',
  domainBox: true,
  filmFps: 30,
  filmStepsPerSec: 4,
  filmFrom: 0,
  filmTo: 0,
  filmOrbit: 0,
  filmOverlay: true,
  filmQuality: 'haute',
  filmFormat: 'MP4',
  gifWidth: 640,
  speedExp: 0,
  fov: 75,
  // fluid (hippoLBM / exaCoLD grids)
  fluidVisible: true,
  fluidField: '',
  fluidColormap: 'viridis',
  fluidAutoRange: true,
  fluidMin: 0,
  fluidMax: 1,
  fluidSliceX: false, fluidPosX: 0.5,
  fluidSliceY: false, fluidPosY: 0.5,
  fluidSliceZ: false, fluidPosZ: 0.5,
  fluidOpacity: 1,
  fluidVolume: false,
  fluidVolumeDensity: 12,
  fluidVolumeThreshold: 0.1,
  fluidHideObstacles: true,
  fluidArrows: true,
  fluidArrowCount: 3000,
  fluidArrowScale: 1.5,
  fluidArrowColor: '#ffffff',
  fluidBudget: 8,
};

// ============================================================ worker pool
const workers = [];
let jobId = 0;
const pending = new Map();
const NWORKERS = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
for (let i = 0; i < NWORKERS; i++) {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  w.onmessage = (ev) => {
    const p = pending.get(ev.data.id);
    pending.delete(ev.data.id);
    w.busy--;
    if (ev.data.error) p.reject(new Error(ev.data.error)); else p.resolve(ev.data.result);
  };
  w.busy = 0;
  workers.push(w);
}
function runJob(job, files, extra = {}) {
  const w = workers.reduce((a, b) => (b.busy < a.busy ? b : a));
  w.busy++;
  const id = ++jobId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, job, files, ...extra });
  });
}

// ============================================================ dataset
let source = null;
let particleSeries = null;
let layers = [];          // { series, steps, visible, opacity, color, name, obj }
let steps = [];           // timesteps of the particle series
let frameIndex = 0;
const cache = new Map();  // step -> Promise<frame>
let current = null;       // { step, data, mesh }
let sceneScale = 1, baseSpeed = 1;
let bboxData = null;

const extraFiles = new Map(); // 'local:<name>' -> File (STL meshes added from disk)

async function resolveFiles(path) {
  if (extraFiles.has(path)) return [extraFiles.get(path)];
  // parallel files -> their pieces ; serial files -> themselves
  if (/\.p(vtu|vtp|vtr)$/i.test(path)) {
    const txt = await source.text(path);
    return parseParallelSources(txt).map((s) => source.ref(normalize(dirname(path) + s)));
  }
  return [source.ref(path)];
}

function loadParticles(step) {
  if (cache.has(step)) { const p = cache.get(step); cache.delete(step); cache.set(step, p); return p; }
  const path = particleSeries.frames.get(step);
  const p = particleSeries.ext === 'dump'
    ? ensureShapes().then((shapes) => runJob('dump', [source.ref(path)], { shapes }))
    : resolveFiles(path).then((files) => runJob('particles', files));
  p.catch(() => cache.delete(step));
  cache.set(step, p);
  while (cache.size > S.cacheFrames) {
    const victim = [...cache.keys()].find((k) => k !== step && k !== current?.step);
    if (victim === undefined) break;
    cache.delete(victim);
  }
  return p;
}

const layerCache = new Map(); // path -> Promise
function loadLayer(path) {
  if (!layerCache.has(path)) {
    const p = resolveFiles(path).then((files) => runJob('polydata', files));
    p.catch(() => layerCache.delete(path));
    layerCache.set(path, p);
    if (layerCache.size > 6 * Math.max(1, layers.length)) layerCache.delete(layerCache.keys().next().value);
  }
  return layerCache.get(path);
}

function layerPathFor(layer, step) {
  // last frame of the layer whose step <= particle step (or the first one)
  let best = layer.steps[0];
  for (const s of layer.steps) { if (s <= step) best = s; else break; }
  return layer.series.frames.get(best);
}

// ---- particle sources: VTU series or binary dumps (+ shapes file)
let particleCandidates = [];
let shapeFiles = [];
let shapesPromise = null, shapesKey = null, shapesOverride = null;

function ensureShapes() {
  if (shapesOverride) return Promise.resolve(shapesOverride.shapes);
  if (!S.shapeFile) {
    // no shape file: every particle is drawn as a sphere of radius "radius" (exact for sphere simulations)
    if (!ensureShapes.warned) { ensureShapes.warned = true; flash('Pas de fichier .shp : particules dessinées en sphères (champ radius). Charger un .shp dans Réglages › Données pour les polyèdres.'); }
    return Promise.resolve([]);
  }
  if (shapesKey !== S.shapeFile) {
    shapesKey = S.shapeFile;
    shapesPromise = source.text(S.shapeFile).then(parseShapes);
    shapesPromise.catch(() => { shapesKey = null; });
  }
  return shapesPromise;
}

function seriesLabel(s) {
  const dir = s.dir.replace(/\/$/, '');
  return `${s.ext === 'dump' ? 'dump' : s.ext.toUpperCase()} : ${dir ? dir + '/' : ''}${s.prefix} (${s.frames.size})`;
}

function defaultShapeFile(dumpSeries) {
  if (!shapeFiles.length) return '';
  const restart = shapeFiles.filter((f) => /RestartShapeFile\.shp$/i.test(f));
  const sameDir = (list) => list.find((f) => dumpSeries && dirname(f) === dumpSeries.dir);
  return sameDir(restart) || restart[0] || sameDir(shapeFiles) || shapeFiles[0];
}

async function selectParticleSeries(key, first = false) {
  const s = particleCandidates.find((c) => c.key === key) || particleCandidates[0];
  const prevStep = current?.step;
  particleSeries = s;
  S.particleSource = s.key;
  if (s.ext === 'dump' && !S.shapeFile && !shapesOverride) S.shapeFile = defaultShapeFile(s);
  cache.clear();
  steps = [...s.frames.keys()].sort((a, b) => a - b);
  $('dataset').textContent = `${source.label} — ${steps.length} pas de temps (${s.ext === 'dump' ? '.dump' : s.ext.endsWith('vtp') ? 'sphères VTP' : 'VTU'})`;
  $('timeline-slider').max = steps.length - 1;
  S.filmFrom = 0; S.filmTo = steps.length - 1;
  if (guiFilmFrom) { guiFilmFrom.max(steps.length - 1).updateDisplay(); guiFilmTo.max(steps.length - 1).updateDisplay(); }
  if (guiField) guiField._init = false;
  // keep the closest time step when switching
  let idx = 0;
  if (prevStep !== undefined) { let best = Infinity; steps.forEach((st, i) => { if (Math.abs(st - prevStep) < best) { best = Math.abs(st - prevStep); idx = i; } }); }
  await showFrame(idx, first || !bboxData);
}

async function loadShapeFileFromDisk(file) {
  try {
    const shapes = parseShapes(await file.text());
    shapesOverride = { name: file.name, shapes };
    flash(`${file.name} : ${shapes.length} formes chargées`);
    if (particleSeries?.ext === 'dump') { cache.clear(); await showFrame(frameIndex, !bboxData); }
  } catch (e) { showError(e); }
}

async function openSource(src) {
  // reset any previously opened dataset
  cache.clear(); layerCache.clear();
  for (const L of layers) if (L.obj) layerGroup.remove(L.obj);
  if (current) { world.remove(current.obj.group); disposeParticleObjects(current.obj); current = null; }
  selection = null; follow = null; uniforms.uSel.value = -1; bboxData = null;
  source = src;
  const all = src.list();
  const series = findSeries(all);
  shapeFiles = all.filter((f) => /\.shp$/i.test(f)).sort();
  S.shapeFile = ''; shapesKey = null; shapesOverride = null; ensureShapes.warned = false;
  // particles: .pvtu/.vtu (polyhedra), <sim>_*.pvtp/.vtp (sphere simulations, point clouds), .dump.
  // Point-cloud series are particles when named after the code (exaDEM, exaCoLD…) or "particles"/"spheres";
  // the other .pvtp (contact network, OBB, interfaces, drivers) are layers.
  const PARTICLE_NAME = /exa(dem|cold)|particle|sphere|grain/i;
  const vtus = series.filter((s) => s.ext === 'pvtu' || s.ext === 'vtu' || ((s.ext === 'pvtp' || s.ext === 'vtp') && PARTICLE_NAME.test(s.prefix)));
  const dumps = series.filter((s) => s.ext === 'dump');
  particleCandidates = [...vtus, ...dumps];
  const preferred = vtus.find((s) => PARTICLE_NAME.test(s.prefix)) || vtus[0] || dumps.find((s) => PARTICLE_NAME.test(s.prefix)) || dumps[0];
  if (!preferred) throw new Error('Aucune série de particules (.pvtu/.vtu, exadem/exacold_*.pvtp ou .dump) trouvée dans ' + src.label);
  particleSeries = preferred;
  if (dumps.length) S.shapeFile = defaultShapeFile(dumps[0]);
  // fluid: rectilinear grids (hippoLBM / exaCoLD, ParaviewOutput/hippoLBM_<step>.pvtr)
  const grids = series.filter((s) => s.ext === 'pvtr' || s.ext === 'vtr');
  resetFluid(grids.find((s) => /hippo|lbm|fluid/i.test(s.prefix)) || grids[0] || null);
  const others = series.filter((s) => !particleCandidates.includes(s) && !grids.includes(s));
  layers = others.map((s) => {
    // a raw .stl next to an output series of the same name (exaDEM writes <stl name>_<step>.vtk, already
    // scaled / rotated / moved) is only shown on demand
    const shadowed = s.ext === 'stl' && others.some((o) => o !== s && o.ext !== 'stl' && o.prefix.toLowerCase() === s.prefix.toLowerCase());
    const name = s.dir === '_case/' ? `${s.prefix}.stl (dossier du cas)`
      : (s.dir ? s.dir.replace(/ParaviewOutputFiles\/?/, '') : '') + s.prefix + (s.ext === 'stl' ? '.stl' : '');
    return makeLayer(s, name, shadowed);
  });
  $('splash').classList.add('hidden');
  buildGUI();
  await selectParticleSeries(preferred.key, true);
}

/** contact networks, OBBs and interfaces are hidden by default; everything else is a driver / wall / mesh */
function makeLayer(s, name, hidden = false) {
  const n = s.prefix.toLowerCase();
  const isContact = /contact/.test(n);
  const isAux = isContact || /obb|interface/.test(n);
  return {
    series: s, name, steps: [...s.frames.keys()].sort((a, b) => a - b),
    visible: !isAux && !hidden, opacity: isAux ? 1 : 0.35, color: isContact ? '#ff8040' : isAux ? '#c0c0c0' : '#9aa4b8',
    obj: null, path: null, isContact, flat: s.ext === 'stl', radius: 0, shape: undefined,
  };
}

async function addSTLFiles(files) {
  const added = [];
  for (const f of files) {
    if (!/\.stl$/i.test(f.name)) continue;
    const key = 'local:' + f.name;
    extraFiles.set(key, f);
    layerCache.delete(key);
    const old = layers.findIndex((L) => L.series.key === key);
    if (old >= 0) { const L = layers[old]; if (L.obj) layerGroup.remove(L.obj); layers.splice(old, 1); }
    layers.push(makeLayer({ key, prefix: f.name.replace(/\.stl$/i, ''), dir: '', ext: 'stl', frames: new Map([[0, key]]), static: true }, f.name));
    added.push(f.name);
  }
  if (!added.length) { flash('Aucun fichier .stl'); return; }
  buildGUI();
  if (current) await updateLayers(steps[frameIndex]);
  flash(`${added.join(', ')} ajouté${added.length > 1 ? 's' : ''} (tel quel : ni échelle, ni rotation, ni déplacement du .msp)`);
}

// ============================================================ simulation domain box (dumps)
let domainBox = null;
function updateDomainBox(data) {
  if (domainBox) { world.remove(domainBox); domainBox.geometry.dispose(); domainBox = null; }
  if (!data.domainBounds || !S.domainBox) return;
  const [x0, y0, z0, x1, y1, z1] = data.domainBounds, X = data.xform;
  const c = [];
  for (const z of [z0, z1]) for (const y of [y0, y1]) for (const x of [x0, x1]) c.push([X[0] * x + X[1] * y + X[2] * z, X[3] * x + X[4] * y + X[5] * z, X[6] * x + X[7] * y + X[8] * z]);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(E.flatMap(([a, b]) => [...c[a], ...c[b]]), 3));
  domainBox = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x7fb2ff, transparent: true, opacity: 0.6 }));
  world.add(domainBox);
}

// ============================================================ particle materials (see particles.js)
const clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
const geomCache = new Map();
const SRGB2LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

function updateClip() {
  setClipping(S.clip ? [clipPlane] : []);
  if (!S.clip || !bboxData) return;
  const ax = { x: 0, y: 1, z: 2 }[S.clipAxis];
  const n = new THREE.Vector3(); n.setComponent(ax, S.clipFlip ? -1 : 1);
  const p = new THREE.Vector3(); p.setComponent(ax, S.clipPos);
  world.updateMatrixWorld();
  clipPlane.setFromNormalAndCoplanarPoint(n, p).applyMatrix4(world.matrixWorld);
}

// ============================================================ fields / colors
function fieldOptions(data) {
  const opts = { 'Uniforme': 'solid:' };
  for (const [k, a] of Object.entries(data.cellData)) {
    if (a.ncomp === 1) opts[k] = k + ':0';
    else if (a.ncomp === 3) { opts[k + ' |·|'] = k + ':mag'; ['x', 'y', 'z'].forEach((c, i) => (opts[`${k} ${c}`] = `${k}:${i}`)); }
    else if (a.ncomp === 9) {
      opts[k + ' |·|'] = k + ':mag'; opts[k + ' tr/3'] = k + ':tr';
      ['xx', 'xy', 'xz', 'yx', 'yy', 'yz', 'zx', 'zy', 'zz'].forEach((c, i) => (opts[`${k} ${c}`] = `${k}:${i}`));
    } else { opts[k + ' |·|'] = k + ':mag'; for (let i = 0; i < a.ncomp; i++) opts[`${k} [${i}]`] = `${k}:${i}`; }
  }
  return opts;
}
const isCategorical = (name) => /^(type|group|cluster|id|rank)$/i.test(name);

function cellScalars(data, spec) {
  const [name, mode] = spec.split(':');
  const a = data.cellData[name];
  if (!a) return null;
  const n = data.nCells, nc = a.ncomp, src = a.data, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * nc;
    if (mode === 'mag') { let s = 0; for (let j = 0; j < nc; j++) s += src[o + j] ** 2; out[i] = Math.sqrt(s); }
    else if (mode === 'tr') out[i] = (src[o] + src[o + 4] + src[o + 8]) / 3;
    else out[i] = src[o + +mode];
  }
  return out;
}

function fieldSpec() {
  const f = S.field;
  if (f.includes(':')) return f;
  return current?.data.cellData[f] ? f + ':0' : 'solid:';
}

let colorLegend = null;
function recolor() {
  if (!current) return;
  const data = current.data;
  const spec = fieldSpec();
  const [name] = spec.split(':');
  const vals = name === 'solid' ? null : cellScalars(data, spec);
  const cat = vals && S.colormap === 'catégories';
  const rgb = new Uint8Array(data.nCells * 3);
  if (!vals) for (let i = 0; i < data.nCells; i++) rgb.set([196, 170, 128], 3 * i);
  else if (cat) for (let i = 0; i < data.nCells; i++) rgb.set(categorical(vals[i]), 3 * i);
  else {
    if (S.autoRange) {
      let lo = Infinity, hi = -Infinity;
      for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }
      S.rangeMin = lo; S.rangeMax = hi;
      gui?.controllersRecursive().forEach((c) => c.updateDisplay());
    }
    const L = lut(S.colormap), lo = S.rangeMin, span = (S.rangeMax - S.rangeMin) || 1;
    for (let i = 0; i < data.nCells; i++) {
      const k = 3 * Math.max(0, Math.min(255, Math.round(((vals[i] - lo) / span) * 255)));
      rgb[3 * i] = L[k]; rgb[3 * i + 1] = L[k + 1]; rgb[3 * i + 2] = L[k + 2];
    }
  }
  const lin = new Float32Array(rgb.length);
  for (let k = 0; k < rgb.length; k++) lin[k] = SRGB2LIN[rgb[k]];
  applyColors(current.obj, lin);
  // colorbar
  colorLegend = !vals ? null : cat
    ? { title: name, categories: (() => { const u = [...new Set(vals)].sort((x, y) => x - y); return u.length <= 12 ? u : []; })() }
    : { title: Object.entries(fieldOptions(data)).find(([, v]) => v === spec)?.[0] || spec, colormap: S.colormap, min: fmt(S.rangeMin), max: fmt(S.rangeMax) };
  const bar = $('colorbar');
  if (!vals || cat) { bar.classList.toggle('hidden', !cat); if (cat) {
      const uniq = [...new Set(vals)].sort((x, y) => x - y);
      $('cb-grad').style.background = 'none';
      $('cb-title').textContent = name + (uniq.length > 12 ? ` (${uniq.length.toLocaleString('fr')} valeurs)` : '');
      $('cb-min').innerHTML = uniq.length > 12 ? '' : uniq.map((v) => `<span class="sw" style="background:rgb(${categorical(v).join(',')})"></span>${v}`).join(' ');
      $('cb-max').textContent = '';
    } }
  else {
    bar.classList.remove('hidden');
    $('cb-grad').style.background = gradientCSS(S.colormap);
    $('cb-title').textContent = Object.entries(fieldOptions(data)).find(([, v]) => v === spec)?.[0] || spec;
    $('cb-min').textContent = fmt(S.rangeMin); $('cb-max').textContent = fmt(S.rangeMax);
  }
}
const fmt = (v) => (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : +v.toPrecision(4) + '');

// ============================================================ frames
let showToken = 0;
async function showFrame(i, first = false) {
  i = Math.max(0, Math.min(steps.length - 1, i));
  const token = ++showToken;
  const step = steps[i];
  const loadingTimer = setTimeout(() => $('loading').classList.remove('hidden'), 150);
  let data;
  try {
    data = await loadParticles(step);
  } catch (e) { clearTimeout(loadingTimer); $('loading').classList.add('hidden'); showError(e); return; }
  clearTimeout(loadingTimer);
  if (token !== showToken) return;
  $('loading').classList.add('hidden');

  const obj = buildParticleObjects(data, geomCache, S.rounded);
  const [bmin, bmax] = data.bbox;

  const prev = current;
  // follow mode: compute where the followed particle was
  let followPrev = null;
  if (follow && prev) followPrev = particleWorldPos(prev.data, follow.index);

  if (prev) { world.remove(prev.obj.group); disposeParticleObjects(prev.obj); }
  world.add(obj.group);
  current = { step, data, obj, idMap: null };
  frameIndex = i;
  if (first) { bboxData = new THREE.Box3(new THREE.Vector3(...bmin), new THREE.Vector3(...bmax)); applyUpAxis(true); }
  updateDomainBox(data);
  if (data.missingTypes?.length) flash(`Types sans forme dans le .shp : ${data.missingTypes.join(', ')} (dessinés en sphères)`);

  // selection keeps the same particle id across frames
  if (selection) {
    const idx = indexOfId(selection.id);
    selection.index = idx; uniforms.uSel.value = idx;
    if (idx < 0) { selection = null; follow = null; $('target-pinned').classList.add('hidden'); }
  }
  if (follow && selection && followPrev) {
    follow.index = selection.index;
    const now = particleWorldPos(current.data, follow.index);
    camera.position.add(now.sub(followPrev));
  }
  recolor();
  updateHUD();
  // prefetch
  for (let k = 1; k <= 2; k++) if (i + k < steps.length) loadParticles(steps[i + k]).catch(() => {});
  await updateLayers(step);
  await updateFluid(step);
}

// ============================================================ fluid (hippoLBM / exaCoLD)
// A frame is ~40 bytes per node in ASCII: the worker streams it, drops ghosts and subsamples above
// S.fluidBudget million nodes; only slices and arrows are drawn (see fluid.js).
let fluid = null; // { series, steps, cache: Map(path -> Promise<grid>), path, grid }
const fluidView = new FluidView(world);
const FLUID_CACHE = 3;

function resetFluid(series) {
  fluidView.clear(); fluidView.setGrid(null);
  fluid = series ? { series, steps: [...series.frames.keys()].sort((a, b) => a - b), cache: new Map(), path: null, grid: null } : null;
  S.fluidField = '';
  $('colorbar-fluid').classList.add('hidden');
}

function fluidPathFor(step) {
  let best = fluid.steps[0];
  for (const s of fluid.steps) { if (s <= step) best = s; else break; }
  return fluid.series.frames.get(best);
}

function loadFluid(path) {
  const c = fluid.cache;
  if (c.has(path)) { const p = c.get(path); c.delete(path); c.set(path, p); return p; }
  const p = (async () => {
    let whole = null;
    if (/\.pvtr$/i.test(path)) {
      const m = (await source.text(path)).match(/WholeExtent\s*=\s*"([^"]*)"/);
      if (m) whole = m[1].trim().split(/\s+/).map(Number);
    }
    const files = await resolveFiles(path);
    return runJob('grid', files, { whole, budget: S.fluidBudget * 1e6 });
  })();
  p.catch(() => c.delete(path));
  c.set(path, p);
  while (c.size > FLUID_CACHE) c.delete(c.keys().next().value);
  return p;
}

function fluidOptions() {
  return {
    visible: S.fluidVisible, field: S.fluidField, colormap: S.fluidColormap, autoRange: S.fluidAutoRange,
    min: S.fluidMin, max: S.fluidMax, opacity: S.fluidOpacity, hideObstacles: S.fluidHideObstacles,
    slices: [{ on: S.fluidSliceX, pos: S.fluidPosX }, { on: S.fluidSliceY, pos: S.fluidPosY }, { on: S.fluidSliceZ, pos: S.fluidPosZ }],
    volume: S.fluidVolume, volumeDensity: S.fluidVolumeDensity, volumeThreshold: S.fluidVolumeThreshold,
    arrows: S.fluidArrows, arrowCount: S.fluidArrowCount, arrowScale: S.fluidArrowScale, arrowColor: S.fluidArrowColor,
  };
}

function redrawFluid() {
  if (!fluid?.grid) return;
  fluidView.rebuild(fluidOptions());
  if (S.fluidAutoRange) { [S.fluidMin, S.fluidMax] = fluidView.range; }
  const g = fluid.grid, bar = $('colorbar-fluid');
  bar.classList.toggle('hidden', !S.fluidVisible || !(S.fluidVolume || S.fluidSliceX || S.fluidSliceY || S.fluidSliceZ));
  const label = Object.entries(fluidFieldOptions(g)).find(([, v]) => v === S.fluidField)?.[0] || S.fluidField;
  $('cbf-title').textContent = `Fluide : ${label}` + (g.stride > 1 ? ` (1 nœud sur ${g.stride})` : '');
  $('cbf-grad').style.background = gradientCSS(S.fluidColormap);
  $('cbf-min').textContent = fmtNum(fluidView.range[0]);
  $('cbf-max').textContent = fmtNum(fluidView.range[1]);
}
const fmtNum = (v) => (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-2 && v !== 0) ? v.toExponential(2) : (+v.toPrecision(4)).toString());

async function updateFluid(step) {
  if (!fluid) return;
  if (!S.fluidVisible) { fluidView.group.visible = false; $('colorbar-fluid').classList.add('hidden'); return; }
  const path = fluidPathFor(step);
  if (path !== fluid.path) {
    let g;
    const t = setTimeout(() => { $('loading').textContent = 'chargement du fluide…'; $('loading').classList.remove('hidden'); }, 150);
    try { g = await loadFluid(path); } catch (e) { showError(e); return; } finally { clearTimeout(t); $('loading').classList.add('hidden'); $('loading').textContent = 'chargement…'; }
    if (steps[frameIndex] !== step) return; // stale
    const first = !fluid.grid;
    fluid.grid = g; fluid.path = path;
    fluidView.setGrid(g);
    if (first) {
      S.fluidField = defaultFluidField(g);
      // default: one slice across the thinnest direction of the domain
      if (!S.fluidSliceX && !S.fluidSliceY && !S.fluidSliceZ) {
        const a = g.dims.indexOf(Math.min(...g.dims));
        S[['fluidSliceX', 'fluidSliceY', 'fluidSliceZ'][a]] = true;
      }
      buildGUI();
    }
  }
  redrawFluid();
  // prefetch the fluid frame of the next particle steps
  for (let k = 1; k <= 2; k++) {
    const i = frameIndex + k;
    if (i < steps.length) { const p = fluidPathFor(steps[i]); if (p !== fluid.path) { loadFluid(p).catch(() => {}); break; } }
  }
}

async function updateLayers(step) {
  for (const L of layers) {
    if (!L.visible) { if (L.obj) L.obj.visible = false; continue; }
    const path = layerPathFor(L, step);
    if (L.obj && L.path === path) { L.obj.visible = true; applyLayerStyle(L); continue; }
    let d;
    try { d = await loadLayer(path); } catch (e) { showError(e); continue; }
    if (!d.tris.length && !d.segs.length && d.position.length && L.shape === undefined) await findLayerShape(L, d);
    if (steps[frameIndex] !== step) return; // stale
    if (L.obj) { layerGroup.remove(L.obj); L.obj.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
    L.obj = buildLayerObject(L, d);
    L.path = path;
    layerGroup.add(L.obj);
    applyLayerStyle(L);
  }
}

/**
 * Drivers registered from a .shp (register_stl_mesh with a shape file) are written by exaDEM as their vertices only,
 * without faces nor edges. The topology and the Minkowski radius are then taken from the .shp of the same name.
 */
async function findLayerShape(L, d) {
  L.shape = null;
  const nv = d.position.length / 3;
  const want = L.series.prefix.toLowerCase() + '.shp';
  const file = shapeFiles.find((f) => f.split('/').pop().toLowerCase() === want);
  if (file) {
    try {
      const shapes = parseShapes(await source.text(file));
      const sh = shapes.find((x) => x.name.toLowerCase() === L.series.prefix.toLowerCase()) || shapes[0];
      if (sh.nv === nv) { L.shape = sh; L.shapeFile = file; L.opacity = 1; } // thin rods: opaque
    } catch (e) { console.warn(e); }
  }
  if (!L.radius) {
    const b = new THREE.Box3().setFromArray(d.position), diag = b.getSize(new THREE.Vector3()).length();
    const ref = bboxData ? bboxData.getSize(new THREE.Vector3()).length() : diag;
    L.radius = L.shape?.radius || Math.max(diag, ref) * 0.004;
  }
  if (!L.shape) flash(`${L.name} : sommets seulement (pas de ${want} trouvé) — dessinés en sphères`);
  buildGUI();
}

const unitSphere = new THREE.SphereGeometry(1, 16, 12);
const unitTube = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0);

function buildSkeleton(L, d, grp) {
  const P = d.position, nv = P.length / 3, r = L.radius;
  const mat = () => new THREE.MeshStandardMaterial({ color: L.color, roughness: 0.6, metalness: 0.1 });
  const M = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  const balls = new THREE.InstancedMesh(unitSphere, mat(), nv);
  for (let i = 0; i < nv; i++) balls.setMatrixAt(i, M.makeScale(r, r, r).setPosition(P[3 * i], P[3 * i + 1], P[3 * i + 2]));
  grp.add(balls);
  const sh = L.shape;
  if (!sh) return;
  const E = sh.edges.slice();
  if (!E.length) for (let f = 0; f < sh.faces.length;) { const k = sh.faces[f]; for (let j = 0; j < k; j++) E.push(sh.faces[f + 1 + j], sh.faces[f + 1 + (j + 1) % k]); f += k + 1; }
  if (E.length) {
    const tubes = new THREE.InstancedMesh(unitTube, mat(), E.length / 2);
    for (let e = 0; e < E.length; e += 2) {
      v.fromArray(P, 3 * E[e]); w.fromArray(P, 3 * E[e + 1]).sub(v);
      const len = w.length();
      q.setFromUnitVectors(Y, w.normalize());
      tubes.setMatrixAt(e / 2, M.compose(v, q, new THREE.Vector3(r, len, r)));
    }
    grp.add(tubes);
  }
  if (sh.nf) {
    // faces pushed outwards by r along their normal (flat parts of the spheropolyhedron)
    const pos = [];
    for (let f = 0; f < sh.faces.length;) {
      const k = sh.faces[f], ids = sh.faces.slice(f + 1, f + 1 + k);
      const a = new THREE.Vector3().fromArray(P, 3 * ids[0]), b = new THREE.Vector3().fromArray(P, 3 * ids[1]), c = new THREE.Vector3().fromArray(P, 3 * ids[2]);
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      for (const sgn of [1, -1]) for (let j = 1; j < k - 1; j++) for (const id of [ids[0], ids[j], ids[j + 1]]) pos.push(...v.fromArray(P, 3 * id).addScaledVector(n, sgn * r).toArray());
      f += k + 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    grp.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: L.color, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.1 })));
  }
}

function buildLayerObject(L, d) {
  const grp = new THREE.Group();
  if (!d.tris.length && !d.segs.length && d.position.length) buildSkeleton(L, d, grp);
  if (d.tris.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
    g.setIndex(new THREE.BufferAttribute(d.tris, 1));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: L.color, side: THREE.DoubleSide, roughness: 0.7, metalness: 0.1, flatShading: L.flat });
    grp.add(new THREE.Mesh(g, m));
  }
  if (d.segs.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
    g.setIndex(new THREE.BufferAttribute(d.segs, 1));
    const fn = d.pointData.fn;
    const m = new THREE.LineBasicMaterial({ color: L.color });
    if (fn && fn.ncomp === 3) {
      // color contacts by |fn| (normalized by the max of the frame)
      const n = d.position.length / 3, mag = new Float32Array(n);
      let hi = 0;
      for (let i = 0; i < n; i++) { mag[i] = Math.hypot(fn.data[3 * i], fn.data[3 * i + 1], fn.data[3 * i + 2]); hi = Math.max(hi, mag[i]); }
      const col = new Uint8Array(3 * n), Lt = lut('inferno');
      for (let i = 0; i < n; i++) { const k = 3 * Math.round(60 + 195 * (mag[i] / (hi || 1))); col[3 * i] = Lt[k]; col[3 * i + 1] = Lt[k + 1]; col[3 * i + 2] = Lt[k + 2]; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
      m.vertexColors = true; m.color.set(0xffffff);
    }
    grp.add(new THREE.LineSegments(g, m));
  }
  return grp;
}

function applyLayerStyle(L) {
  if (!L.obj) return;
  L.obj.traverse((o) => {
    if (!o.material) return;
    if (!o.material.vertexColors) o.material.color.set(L.color);
    o.material.opacity = L.opacity;
    o.material.transparent = L.opacity < 1;
    o.material.depthWrite = L.opacity >= 1;
  });
}

function indexOfId(id) {
  const ids = current.data.cellData.id?.data;
  if (!ids) return id < current.data.nCells ? id : -1;
  if (!current.idMap) { current.idMap = new Map(); for (let i = 0; i < ids.length; i++) current.idMap.set(ids[i], i); }
  return current.idMap.get(id) ?? -1;
}
function particleWorldPos(data, idx) {
  const c = data.centers;
  return world.localToWorld(new THREE.Vector3(c[3 * idx], c[3 * idx + 1], c[3 * idx + 2]));
}

// ============================================================ orientation / camera placement
function applyUpAxis(placeCamera) {
  world.rotation.set(0, 0, 0);
  if (S.upAxis === 'Z') world.rotation.x = -Math.PI / 2;
  else if (S.upAxis === 'X') world.rotation.z = Math.PI / 2;
  world.updateMatrixWorld(true);
  if (!bboxData) return;
  const wb = bboxData.clone().applyMatrix4(world.matrixWorld);
  const size = wb.getSize(new THREE.Vector3());
  const diag = size.length() || 1;
  sceneScale = diag;
  const sizes = current.data.sizes;
  const sorted = Array.from(sizes.subarray(0, Math.min(sizes.length, 5000))).sort((a, b) => a - b);
  const grain = sorted[sorted.length >> 1] || diag / 100;
  baseSpeed = Math.max(grain * 8, diag / 25);
  camera.near = Math.max(grain * 0.02, diag * 1e-5);
  camera.far = diag * 30;
  camera.updateProjectionMatrix();
  headlamp.distance = 0;
  scene.fog = S.fog ? new THREE.FogExp2(BG, 2.5 / diag) : null;
  if (grid) { scene.remove(grid); grid.geometry.dispose(); }
  grid = new THREE.GridHelper(diag * 3, 60, 0x4a5060, 0x2a2e38);
  grid.userData.diag = diag;
  grid.position.set(wb.getCenter(new THREE.Vector3()).x, wb.min.y - grain, wb.getCenter(new THREE.Vector3()).z);
  grid.visible = S.grid;
  scene.add(grid);
  applyBackground();
  if (placeCamera) {
    const c = wb.getCenter(new THREE.Vector3());
    camera.position.set(c.x + size.x * 0.2, c.y + size.y * 0.15, wb.max.z + Math.max(size.x, size.y) * 0.9);
    camera.lookAt(c);
  }
  if (guiClipPos) {
    const ax = { x: 0, y: 1, z: 2 }[S.clipAxis];
    const lo = bboxData.min.getComponent(ax), hi = bboxData.max.getComponent(ax);
    if (!(S.clipPos >= lo && S.clipPos <= hi)) S.clipPos = (lo + hi) / 2;
    guiClipPos.min(lo).max(hi).step((hi - lo) / 500).updateDisplay();
  }
  updateClip();
}

// ============================================================ GUI
let gui = null, guiClipPos = null, guiField = null, guiFilmFrom = null, guiFilmTo = null;
function buildGUI() {
  gui?.destroy();
  gui = new GUI({ title: 'Réglages (Échap pour libérer la souris)' });
  gui.domElement.style.zIndex = 20;
  const dc = gui.addFolder('Données');
  dc.add(S, 'particleSource', Object.fromEntries(particleCandidates.map((c) => [seriesLabel(c), c.key]))).name('Particules').listen()
    .onChange((k) => selectParticleSeries(k).catch(showError));
  if (particleCandidates.some((c) => c.ext === 'dump')) {
    dc.add(S, 'shapeFile', Object.fromEntries([['(aucun)', ''], ...shapeFiles.map((f) => [f, f])])).name('Formes (.shp)').listen()
      .onChange(() => { shapesOverride = null; if (particleSeries.ext === 'dump') { cache.clear(); showFrame(frameIndex).catch(showError); } });
    dc.add({ load: () => $('pick-shp').click() }, 'load').name('Charger un .shp…');
    dc.add(S, 'domainBox').name('Boîte du domaine').onChange(() => current && updateDomainBox(current.data));
  }
  if (particleCandidates.length < 2 && !particleCandidates.some((c) => c.ext === 'dump')) dc.close();

  const fc = gui.addFolder('Couleurs');
  guiField = fc.add(S, 'field', { 'type': 'type' }).name('Champ').onChange(() => { autoColormap(); recolor(); });
  fc.add(S, 'colormap', ['catégories', ...COLORMAPS]).name('Palette').onChange(recolor).listen();
  fc.add(S, 'autoRange').name('Échelle auto').onChange(recolor);
  fc.add(S, 'rangeMin').name('Min').onFinishChange(() => { S.autoRange = false; gui.controllersRecursive().forEach((c) => c.updateDisplay()); recolor(); });
  fc.add(S, 'rangeMax').name('Max').onFinishChange(() => { S.autoRange = false; gui.controllersRecursive().forEach((c) => c.updateDisplay()); recolor(); });
  fc.add(S, 'rounded').name('Arrondi Minkowski').onChange(rebuildParticles);
  fc.add(S, 'edges').name('Arêtes (formes non arrondies)').onChange((v) => (uniforms.uEdges.value = v ? 1 : 0));
  fc.add(S, 'edgeWidth', 0.3, 4, 0.1).name('Épaisseur arêtes').onChange((v) => (uniforms.uEdgeWidth.value = v));

  const vc = gui.addFolder('Vue');
  vc.add(S, 'upAxis', ['X', 'Y', 'Z']).name('Axe vertical').onChange(() => applyUpAxis(true));
  vc.add(S, 'fov', 40, 110, 1).name('Champ de vision').onChange((v) => { camera.fov = v; camera.updateProjectionMatrix(); });
  vc.add(S, 'headlamp').name('Lampe frontale (L)').onChange((v) => (headlamp.visible = v)).listen();
  vc.add(S, 'fog').name('Brouillard (F)').onChange(() => applyUpAxis(false)).listen();
  vc.add(S, 'grid').name('Grille').onChange((v) => grid && (grid.visible = v));
  vc.addColor(S, 'background').name('Fond (B : blanc/sombre)').onChange(applyBackground).listen();
  vc.add(S, 'clip').name('Coupe (K)').onChange(updateClip).listen();
  vc.add(S, 'clipAxis', ['x', 'y', 'z']).name('Axe de coupe').onChange(() => applyUpAxis(false));
  guiClipPos = vc.add(S, 'clipPos', 0, 1, 0.001).name('Position coupe').onChange(updateClip);
  vc.add(S, 'clipFlip').name('Inverser coupe').onChange(updateClip);

  const tc = gui.addFolder('Temps');
  tc.add(S, 'fps', 1, 30, 1).name('Images / s');
  tc.add(S, 'loop').name('Boucle');
  tc.add(S, 'cacheFrames', 2, 40, 1).name('Cache (pas)');

  const mc = gui.addFolder('Film');
  mc.add(S, 'filmFormat', ['MP4', 'GIF']).name('Format').onChange(() => syncFormat());
  guiFilmFrom = mc.add(S, 'filmFrom', 0, Math.max(1, steps.length - 1), 1).name('Du pas n°').listen();
  guiFilmTo = mc.add(S, 'filmTo', 0, Math.max(1, steps.length - 1), 1).name('Au pas n°').listen();
  mc.add(S, 'filmStepsPerSec', 0.25, 30, 0.25).name('Pas de temps / s');
  mc.add(S, 'filmFps', [24, 25, 30, 50, 60]).name('Images / s vidéo');
  mc.add(S, 'filmOrbit', -90, 90, 1).name('Rotation caméra (°/s)');
  const guiQuality = mc.add(S, 'filmQuality', ['normale', 'haute', 'très haute']).name('Qualité');
  const guiGifW = mc.add(S, 'gifWidth', { '320 px': 320, '480 px': 480, '640 px': 640, '800 px': 800, '1024 px': 1024, 'fenêtre': 0 }).name('Largeur GIF');
  mc.add(S, 'filmOverlay').name('Incruster pas + légende');
  const guiExport = mc.add({ go: () => startExport() }, 'go');
  const syncFormat = () => {
    const gif = S.filmFormat === 'GIF';
    guiQuality.show(!gif); guiGifW.show(gif);
    guiExport.name(`🎬 Exporter le film (${S.filmFormat})`);
  };
  syncFormat();
  mc.add({ go: () => toggleLiveRecording() }, 'go').name('⏺ Enregistrement libre (M)');
  mc.close();

  if (fluid) {
    const fl = gui.addFolder('Fluide');
    const redraw = () => redrawFluid();
    fl.add(S, 'fluidVisible').name('Visible').onChange(() => updateFluid(steps[frameIndex]));
    if (fluid.grid) fl.add(S, 'fluidField', fluidFieldOptions(fluid.grid)).name('Champ').onChange(redraw);
    fl.add(S, 'fluidColormap', COLORMAPS.filter((c) => c !== 'catégories')).name('Palette').onChange(redraw);
    fl.add(S, 'fluidAutoRange').name('Échelle auto').onChange(redraw);
    fl.add(S, 'fluidMin').name('Min').onFinishChange(() => { S.fluidAutoRange = false; redraw(); }).listen();
    fl.add(S, 'fluidMax').name('Max').onFinishChange(() => { S.fluidAutoRange = false; redraw(); }).listen();
    for (const a of ['X', 'Y', 'Z']) {
      fl.add(S, 'fluidSlice' + a).name('Coupe ' + a).onChange(redraw).listen();
      fl.add(S, 'fluidPos' + a, 0, 1, 0.001).name('Position ' + a).onChange(redraw);
    }
    fl.add(S, 'fluidOpacity', 0.1, 1, 0.05).name('Opacité des coupes').onChange(redraw);
    fl.add(S, 'fluidVolume').name('Volume (tout le domaine)').onChange(redraw);
    fl.add(S, 'fluidVolumeDensity', 0.5, 60, 0.5).name('Densité du volume').onChange(redraw);
    fl.add(S, 'fluidVolumeThreshold', 0, 0.95, 0.01).name('Seuil du volume').onChange(redraw);
    fl.add(S, 'fluidHideObstacles').name('Masquer obstacles (OBST)').onChange(redraw);
    fl.add(S, 'fluidArrows').name('Flèches de vitesse').onChange(redraw);
    fl.add(S, 'fluidArrowCount', 100, 20000, 100).name('Nombre de flèches').onFinishChange(redraw);
    fl.add(S, 'fluidArrowScale', 0.2, 6, 0.1).name('Taille des flèches').onChange(redraw);
    fl.addColor(S, 'fluidArrowColor').name('Couleur des flèches').onChange(redraw);
    fl.add(S, 'fluidBudget', { '1 M': 1, '2 M': 2, '4 M': 4, '8 M': 8, '16 M': 16, '32 M': 32 }).name('Nœuds max (lecture)')
      .onChange(() => { fluid.cache.clear(); fluid.path = null; updateFluid(steps[frameIndex]); });
    if (fluid.grid) fl.add({ info: `${fluid.grid.dims.join('×')} nœuds` + (fluid.grid.stride > 1 ? `, 1 sur ${fluid.grid.stride}` : '') }, 'info').name('Grille lue').disable();
  }

  const lc = gui.addFolder('Calques');
  for (const L of layers) {
    const f = lc.addFolder(L.name);
    f.add(L, 'visible').name('Visible').onChange(() => updateLayers(steps[frameIndex]));
    f.add(L, 'opacity', 0.05, 1, 0.05).name('Opacité').onChange(() => applyLayerStyle(L));
    f.addColor(L, 'color').name('Couleur').onChange(() => applyLayerStyle(L));
    if (L.shape !== undefined && L.radius) {
      // vertex-only driver (see findLayerShape): radius of the vertex spheres / edge tubes
      f.add(L, 'radius', L.radius / 20, L.radius * 20).name(L.shape ? 'Rayon Minkowski' : 'Rayon des sommets').onFinishChange(() => { L.path = null; updateLayers(steps[frameIndex]); });
    }
    f.close();
  }
  lc.add({ load: () => $('pick-stl').click() }, 'load').name('Ajouter un .stl…');
  if (!layers.length) lc.close();
  if (window.innerWidth < 900) gui.close();
}

function rebuildParticles() {
  if (!current) return;
  world.remove(current.obj.group); disposeParticleObjects(current.obj);
  current.obj = buildParticleObjects(current.data, geomCache, S.rounded);
  world.add(current.obj.group);
  recolor(); updateHUD();
}

function refreshFieldList() {
  if (!guiField || !current) return;
  const opts = fieldOptions(current.data);
  const values = Object.values(opts);
  if (!values.includes(S.field)) {
    S.field = values.includes('type:0') ? 'type:0' : values.includes('velocity:mag') ? 'velocity:mag' : 'solid:';
    autoColormap();
  }
  guiField = guiField.options(opts).onChange(() => { autoColormap(); recolor(); });
  guiField.domElement.parentElement.prepend(guiField.domElement); // keep it first in its folder
  guiField.setValue(S.field);
}
function autoColormap() {
  const name = S.field.split(':')[0];
  if (isCategorical(name)) S.colormap = 'catégories';
  else if (S.colormap === 'catégories') S.colormap = 'viridis';
  S.autoRange = true;
}

// ============================================================ HUD
function updateHUD() {
  if (!current) return;
  $('timeline-slider').value = frameIndex;
  const tt = current.data.time !== undefined ? ` · t = ${fmt(current.data.time)}` : '';
  $('step-label').textContent = `pas ${current.data.dumpStep ?? current.step}${tt}  (${frameIndex + 1}/${steps.length})`;
  const o = current.obj;
  $('info').innerHTML = `<b>${current.data.nCells.toLocaleString('fr')}</b> particules · ${Math.round(o.nTris).toLocaleString('fr')} triangles` + (o.nSpheres ? ` · ${o.nSpheres.toLocaleString('fr')} sphères` : '');
  if (!guiField._init) { guiField._init = true; refreshFieldList(); }
}

function describeCell(idx) {
  const d = current.data;
  const rows = [];
  for (const [k, a] of Object.entries(d.cellData)) {
    const v = Array.from(a.data.subarray(idx * a.ncomp, (idx + 1) * a.ncomp));
    let txt;
    if (a.ncomp === 1) txt = isCategorical(k) ? String(v[0]) : fmt(v[0]);
    else if (a.ncomp === 3) txt = `(${v.map(fmt).join(', ')}) |${fmt(Math.hypot(...v))}|`;
    else txt = `|${fmt(Math.sqrt(v.reduce((s, x) => s + x * x, 0)))}|  tr/3 ${fmt((v[0] + v[4] + v[8]) / 3)}`;
    rows.push(`<tr><td>${k}</td><td>${txt}</td></tr>`);
  }
  const c = d.centers;
  rows.push(`<tr><td>centre</td><td>(${[c[3 * idx], c[3 * idx + 1], c[3 * idx + 2]].map(fmt).join(', ')})</td></tr>`);
  return `<table>${rows.join('')}</table>`;
}

// ============================================================ picking
const pickTarget = new THREE.WebGLRenderTarget(1, 1);
const pickBuf = new Uint8Array(4);
let hoverIndex = -1;
function pickCenter() {
  if (!current) return -1;
  const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
  camera.setViewOffset(w, h, Math.floor(w / 2), Math.floor(h / 2), 1, 1);
  camera.layers.set(1);
  const bg = scene.background, fog = scene.fog;
  scene.background = null; scene.fog = null;
  setPickMode(current.obj, true);
  renderer.setRenderTarget(pickTarget);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.readRenderTargetPixels(pickTarget, 0, 0, 1, 1, pickBuf);
  renderer.setRenderTarget(null);
  setPickMode(current.obj, false);
  scene.background = bg; scene.fog = fog;
  camera.layers.set(0);
  camera.clearViewOffset();
  const id = pickBuf[0] + pickBuf[1] * 256 + pickBuf[2] * 65536 - 1;
  return id;
}

let selection = null; // { index, id }
let follow = null;    // { index }
function select(idx) {
  if (idx < 0) { selection = null; follow = null; uniforms.uSel.value = -1; $('target-pinned').classList.add('hidden'); return; }
  const ids = current.data.cellData.id?.data;
  selection = { index: idx, id: ids ? ids[idx] : idx };
  uniforms.uSel.value = idx;
  $('target-pinned').classList.remove('hidden');
}

// ============================================================ controls
const controls = new PointerLockControls(camera, renderer.domElement);
const keys = new Set();
const velocity = new THREE.Vector3();
let playing = false, lastAdvance = 0;

renderer.domElement.addEventListener('click', () => {
  if (!current) return;
  if (!controls.isLocked) controls.lock();
  else select(hoverIndex);
});
controls.addEventListener('lock', () => { $('help')?.classList.add('hidden'); document.body.classList.add('locked'); });
controls.addEventListener('unlock', () => { $('help')?.classList.remove('hidden'); document.body.classList.remove('locked'); keys.clear(); });
$('help')?.addEventListener('click', () => current && controls.lock());

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  keys.add(e.code);
  if (!current) return;
  // letter shortcuts follow the typed letter (AZERTY: M is not at the QWERTY M position),
  // movement keys (ZQSD/WASD) follow the physical position (e.code, see tick())
  const k = /^[a-z]$/i.test(e.key) ? 'Key' + e.key.toUpperCase()
    : /^Key/.test(e.code) ? 'Char' + e.key // e.g. ',' on the QWERTY M position: no shortcut
    : e.code;
  if (exporting && ['ArrowRight', 'ArrowLeft', 'Period', 'Comma', 'Home', 'End', 'KeyP', 'Enter'].includes(k)) return;
  switch (k) {
    case 'ArrowRight': case 'Period': showFrame(frameIndex + 1); break;
    case 'ArrowLeft': case 'Comma': showFrame(frameIndex - 1); break;
    case 'Home': showFrame(0); break;
    case 'End': showFrame(steps.length - 1); break;
    case 'KeyP': case 'Enter': togglePlay(); break;
    case 'KeyL': S.headlamp = !S.headlamp; headlamp.visible = S.headlamp; break;
    case 'KeyF': S.fog = !S.fog; applyUpAxis(false); break;
    case 'KeyB': S.background = isLightBackground() ? '#15171d' : '#ffffff'; applyBackground(); break;
    case 'KeyK': S.clip = !S.clip; updateClip(); break;
    case 'KeyH': document.body.classList.toggle('nohud'); break;
    case 'KeyR': applyUpAxis(true); velocity.set(0, 0, 0); break;
    case 'KeyV': toggleFollow(); break;
    case 'KeyT': teleportToSelection(); break;
    case 'KeyI': screenshot(); break;
    case 'KeyM': toggleLiveRecording(); break;
    case 'KeyG': cycleField(); break;
    case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': case 'Digit6': case 'Digit7': case 'Digit8': case 'Digit9':
      S.speedExp = +e.code.slice(5) - 5; break;
  }
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('wheel', (e) => {
  if (!controls.isLocked) return;
  S.speedExp = Math.max(-8, Math.min(8, S.speedExp + (e.deltaY > 0 ? -0.5 : 0.5)));
}, { passive: true });

function togglePlay() {
  playing = !playing;
  $('play').textContent = playing ? '❚❚' : '▶';
}
function toggleFollow() {
  if (follow) { follow = null; }
  else if (selection) follow = { index: selection.index };
  else flash('Vise une particule et clique pour la sélectionner d\'abord');
  updateFollowLabel();
}
function updateFollowLabel() { $('follow-label').classList.toggle('hidden', !follow); }
function teleportToSelection() {
  if (!selection) { flash('Aucune particule sélectionnée'); return; }
  const p = particleWorldPos(current.data, selection.index);
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const r = current.data.sizes[selection.index];
  camera.position.copy(p).addScaledVector(dir, -6 * r);
  velocity.set(0, 0, 0);
}
function cycleField() {
  const vals = Object.values(fieldOptions(current.data)).filter((v) => {
    const [k, m] = v.split(':');
    return k === 'solid' || m === 'mag' || m === 'tr' || current.data.cellData[k]?.ncomp === 1;
  });
  const i = vals.indexOf(fieldSpec());
  S.field = vals[(i + 1) % vals.length];
  autoColormap();
  guiField.setValue(S.field);
  flash('Couleur : ' + Object.entries(fieldOptions(current.data)).find(([, v]) => v === S.field)[0]);
}
function screenshot() {
  renderer.render(scene, camera);
  renderer.domElement.toBlob((b) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `exadem_${current.step}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  flash('Capture enregistrée');
}
let flashTimer = 0;
function flash(msg) {
  const el = $('flash'); el.textContent = msg; el.classList.add('show');
  clearTimeout(flashTimer); flashTimer = setTimeout(() => el.classList.remove('show'), 1600);
}
function showError(e) { console.error(e); flash('Erreur : ' + e.message); }

$('play').addEventListener('click', togglePlay);
$('timeline-slider').addEventListener('input', (e) => showFrame(+e.target.value));

// ============================================================ film
const compositor = new Compositor(renderer.domElement);
const live = new LiveRecorder(compositor);
let exporting = false, cancelExport = false;

function filmOverlay() {
  if (!S.filmOverlay || !current) return null;
  return { title: source?.label || '', subtitle: `pas ${current.step}`, legend: colorLegend, light: isLightBackground() };
}
function renderForFilm() {
  uniforms.uHover.value = -1;
  camera.updateMatrixWorld();
  updateSphereLighting(camera, sun.position.clone().normalize(), headlamp.visible);
  fluidView.orient(camera);
  renderer.render(scene, camera);
}
function orbitCamera(angle) {
  if (!angle || !bboxData) return;
  const c = bboxData.getCenter(new THREE.Vector3()).applyMatrix4(world.matrixWorld);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
  camera.position.sub(c).applyQuaternion(q).add(c);
  camera.quaternion.premultiply(q);
}

async function startExport() {
  if (exporting || !current) return;
  const gif = S.filmFormat === 'GIF';
  if (!gif && !canExportMP4()) { flash('Export MP4 impossible : WebCodecs absent (utiliser Chrome/Edge) : choisir le format GIF ou l\'enregistrement libre (M)'); return; }
  if (live.active) await toggleLiveRecording();
  if (playing) togglePlay();
  const from = Math.round(S.filmFrom), to = Math.round(S.filmTo), dir = to >= from ? 1 : -1;
  const nSteps = Math.abs(to - from) + 1;
  const fps = gif ? Math.min(+S.filmFps, GIF_MAX_FPS) : +S.filmFps;
  const holdFrames = Math.max(1, Math.round(fps / S.filmStepsPerSec));
  exporting = true; cancelExport = false;
  const panel = $('film-progress');
  panel.classList.remove('hidden');
  $('film-bar').style.width = '0%';
  $('film-text').textContent = 'préparation…';
  const t0 = performance.now();
  try {
    const res = await exportMovie({
      format: gif ? 'gif' : 'mp4', gifWidth: +S.gifWidth,
      compositor, fps, holdFrames, nSteps,
      quality: { normale: 0.1, haute: 0.2, 'très haute': 0.4 }[S.filmQuality],
      gotoStep: (k) => showFrame(from + dir * k),
      renderFrame: () => { orbitCamera((S.filmOrbit * Math.PI / 180) / fps); renderForFilm(); },
      overlay: filmOverlay,
      isCancelled: () => cancelExport,
      onProgress: (done, total) => {
        const el = (performance.now() - t0) / 1000, rest = el / done * (total - done);
        $('film-bar').style.width = (100 * done / total).toFixed(1) + '%';
        $('film-text').textContent = `${done}/${total} images · reste ~${Math.ceil(rest)} s`;
      },
    });
    window.__exadem.lastFilm = res && { frames: res.frames, size: res.blob.size, w: res.width, h: res.height, ext: res.ext };
    if (res) {
      download(res.blob, `exadem_${steps[from]}-${steps[to]}.${res.ext}`);
      flash(`Film enregistré : ${res.frames} images ${res.width}×${res.height}, ${(res.blob.size / 1e6).toFixed(1)} Mo` + (cancelExport ? ' (interrompu)' : ''));
    }
  } catch (e) { showError(e); }
  finally { exporting = false; panel.classList.add('hidden'); }
}

async function toggleLiveRecording() {
  if (exporting) return;
  if (live.active) {
    $('rec').classList.add('hidden');
    const { blob, ext } = await live.stop();
    download(blob, `exadem_vol_${current?.step ?? 0}.${ext}`);
    flash(`Enregistrement sauvegardé (${(blob.size / 1e6).toFixed(1)} Mo)`);
  } else {
    try { live.start(+S.filmFps); $('rec').classList.remove('hidden'); flash('Enregistrement en cours — M pour arrêter'); }
    catch (e) { showError(e); }
  }
}
$('film-cancel').addEventListener('click', () => { cancelExport = true; });

// ============================================================ main loop
const clock = new THREE.Clock();
let pickTimer = 0, fpsAcc = 0, fpsN = 0, fpsShown = 0;
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.1);
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { fpsShown = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }

  // movement (KeyW/A/S/D are physical positions: ZQSD on AZERTY, WASD on QWERTY)
  if (controls.isLocked) {
    const sp = baseSpeed * Math.pow(2, S.speedExp * 0.5) * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4 : 1);
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize();
    const wish = new THREE.Vector3();
    if (keys.has('KeyW') || keys.has('ArrowUp')) wish.add(fwd);
    if (keys.has('KeyS') || keys.has('ArrowDown')) wish.sub(fwd);
    if (keys.has('KeyD')) wish.add(right);
    if (keys.has('KeyA')) wish.sub(right);
    if (keys.has('Space') || keys.has('KeyE')) wish.y += 1;
    if (keys.has('KeyC') || keys.has('KeyQ')) wish.y -= 1;
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(sp);
    velocity.lerp(wish, 1 - Math.exp(-10 * dt));
    camera.position.addScaledVector(velocity, dt);
  }

  // playback
  if (playing && current) {
    const now = performance.now();
    if (now - lastAdvance > 1000 / S.fps) {
      let next = frameIndex + 1;
      if (next >= steps.length) { if (S.loop) next = 0; else { togglePlay(); next = frameIndex; } }
      if (next !== frameIndex) { lastAdvance = now; showFrame(next); }
    }
  }

  // aim
  pickTimer += dt;
  if (current && pickTimer > 0.1) {
    pickTimer = 0;
    hoverIndex = pickCenter();
    uniforms.uHover.value = hoverIndex;
    const t = $('target');
    if (hoverIndex >= 0 && controls.isLocked) { t.innerHTML = describeCell(hoverIndex); t.classList.remove('hidden'); }
    else t.classList.add('hidden');
    if (selection) $('target-pinned').innerHTML = `<div class="ttl">Sélection${follow ? ' — suivie' : ''}</div>` + describeCell(selection.index);
    const p = world.worldToLocal(camera.position.clone());
    $('cam').textContent = `${fpsShown} fps · position (${fmt(p.x)}, ${fmt(p.y)}, ${fmt(p.z)}) · vitesse ×${fmt(Math.pow(2, S.speedExp * 0.5))}`;
  }
  if (exporting) return; // frames are rendered by the exporter
  if (live.active) uniforms.uHover.value = -1;
  camera.updateMatrixWorld();
  updateSphereLighting(camera, sun.position.clone().normalize(), headlamp.visible);
  fluidView.orient(camera);
  renderer.render(scene, camera);
  if (live.active) compositor.draw(filmOverlay());
}
tick();
window.__exadem = { get fluid() { return fluid; }, fluidView, addSTLFiles, renderer, get layers() { return layers; }, get current() { return current; }, S, camera, world, showFrame, startExport, toggleLiveRecording, selectParticleSeries, select }; // debug console access

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================ startup
$('pick-stl').addEventListener('change', (e) => { addSTLFiles([...e.target.files]).catch(showError); e.target.value = ''; });
$('pick-shp').addEventListener('change', (e) => { if (e.target.files[0]) loadShapeFileFromDisk(e.target.files[0]); e.target.value = ''; });
$('pick-folder').addEventListener('change', async (e) => {
  try { await openSource(LocalSource.fromFileList(e.target.files)); } catch (err) { showSplashError(err); }
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  // loose .stl files dropped on an open dataset: extra layers (anything else opens a new dataset)
  const files = [...e.dataTransfer.files];
  if (current && files.length && files.every((f) => /\.stl$/i.test(f.name))) { addSTLFiles(files).catch(showError); return; }
  try { await openSource(await LocalSource.fromDrop(e.dataTransfer)); } catch (err) { showSplashError(err); }
});
function showSplashError(err) { console.error(err); $('splash-error').textContent = err.message; }

(async () => {
  try {
    if (new URLSearchParams(location.search).has('nohelp')) $('help').remove();
    const src = await ServerSource.open();
    if (src) {
      // serve.py restarted on another folder while this page is open: reload, so that the two runs are never mixed
      setInterval(async () => {
        if (source === src && await src.changed()) {
          flash('Le serveur sert maintenant un autre dossier : rechargement de la page…');
          setTimeout(() => location.reload(), 1200);
        }
      }, 3000);
      await openSource(src);
    }
  } catch (err) { showSplashError(err); }
})();
