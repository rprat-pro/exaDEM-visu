// Reader for exaDEM shape files (.shp): blocks "< ... >" with
//   name <str> / radius <minkowski radius> / nv <n> + n vertex lines / ne <n> + n lines "i j" / nf <n> + n lines "k i0 .. ik-1"
// The particle field "type" is the index of the shape in the file.
export function parseShapes(text) {
  const shapes = [];
  const re = /<([^<>]*)>/g;
  let m;
  while ((m = re.exec(text))) {
    const lines = m[1].split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split(/\s+/));
    const sh = { name: 'shape' + shapes.length, radius: 0, verts: [], faces: [], edges: [], nv: 0, nf: 0 };
    for (let i = 0; i < lines.length; i++) {
      const [k, ...a] = lines[i];
      if (k === 'name') sh.name = a.join(' ');
      else if (k === 'radius') sh.radius = +a[0];
      else if (k === 'nv') {
        sh.nv = +a[0];
        for (let j = 0; j < sh.nv; j++) { const v = lines[i + 1 + j]; sh.verts.push(+v[0], +v[1], +v[2]); }
        i += sh.nv;
      } else if (k === 'ne') {
        const n = +a[0];
        for (let j = 0; j < n; j++) { const e = lines[i + 1 + j]; sh.edges.push(+e[0], +e[1]); }
        i += n;
      }
      else if (k === 'nf') {
        const n = +a[0];
        for (let j = 0; j < n; j++) {
          const f = lines[i + 1 + j].map(Number);
          const k2 = f[0];
          if (k2 >= 3) { sh.faces.push(k2, ...f.slice(1, 1 + k2)); sh.nf++; }
        }
        i += n;
      }
    }
    let maxv = 0;
    for (let j = 0; j < sh.verts.length; j += 3) maxv = Math.max(maxv, Math.hypot(sh.verts[j], sh.verts[j + 1], sh.verts[j + 2]));
    sh.maxv = maxv;
    shapes.push(sh);
  }
  if (!shapes.length) throw new Error('Aucune forme trouvée dans le fichier .shp');
  return shapes;
}
