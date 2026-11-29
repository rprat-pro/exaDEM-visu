// Colormaps as lists of control points (evenly spaced), linearly interpolated.
const CTRL = {
  viridis: ['#440154', '#482878', '#3e4a89', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'],
  plasma: ['#0d0887', '#46039f', '#7201a8', '#9c179e', '#bd3786', '#d8576b', '#ed7953', '#fb9f3a', '#fdca26', '#f0f921'],
  inferno: ['#000004', '#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4446', '#ed6925', '#fb9b06', '#f7d13d', '#fcffa4'],
  turbo: ['#30123b', '#4145ab', '#4675ed', '#39a2fc', '#1bcfd4', '#24eca6', '#61fc6c', '#a4fc3b', '#d1e834', '#f3c63a', '#fe9b2d', '#f36315', '#d93806', '#b11901', '#7a0402'],
  coolwarm: ['#3b4cc0', '#6788ee', '#9abbff', '#c9d7f0', '#edd1c2', '#f7a889', '#e26952', '#b40426'],
  grays: ['#202020', '#f0f0f0'],
};
export const COLORMAPS = Object.keys(CTRL);

const LUT_SIZE = 256;
const LUTS = {};
function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
for (const [name, list] of Object.entries(CTRL)) {
  const c = list.map(hex);
  const lut = new Uint8Array(LUT_SIZE * 3);
  for (let i = 0; i < LUT_SIZE; i++) {
    const t = (i / (LUT_SIZE - 1)) * (c.length - 1);
    const k = Math.min(c.length - 2, Math.floor(t)), f = t - k;
    for (let j = 0; j < 3; j++) lut[3 * i + j] = Math.round(c[k][j] * (1 - f) + c[k + 1][j] * f);
  }
  LUTS[name] = lut;
}
export function lut(name) { return LUTS[name] || LUTS.viridis; }

/** Well separated colors for integer categories (type, group...). */
const CAT = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff', '#9a6324', '#fffac8', '#800000', '#aaffc3', '#808000', '#ffd8b1', '#000075', '#808080'].map(hex);
export function categorical(v) {
  const i = Math.abs(Math.round(v));
  if (i < CAT.length) return CAT[i];
  // golden-ratio hue for large values (ids)
  const h = (i * 0.61803398875) % 1, s = 0.65, l = 0.55;
  const k = (n) => (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
}

export function gradientCSS(name) {
  const l = lut(name), stops = [];
  for (let i = 0; i <= 10; i++) { const k = Math.round(i * 25.5) * 3; stops.push(`rgb(${l[k]},${l[k + 1]},${l[k + 2]}) ${i * 10}%`); }
  return `linear-gradient(to right, ${stops.join(',')})`;
}
