// Movie making:
//  - exportMovie(): frame-exact MP4 (H.264) through WebCodecs + mp4-muxer, stepping through the time steps
//  - LiveRecorder: real-time capture of what is on screen (MediaRecorder, MP4 or WebM)
// Both record a composite canvas = WebGL canvas + optional overlay (dataset, step, color legend).
import { lut, categorical } from './colormaps.js';

const MUXER_URL = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/+esm';

export class Compositor {
  constructor(glCanvas) {
    this.gl = glCanvas;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.lockSize = false;
  }
  /** even dimensions (required by H.264) */
  resize() {
    if (this.lockSize) return;
    this.canvas.width = this.gl.width & ~1;
    this.canvas.height = this.gl.height & ~1;
  }
  /** must be called right after renderer.render() (same task), the WebGL buffer is not preserved */
  draw(overlay) {
    const { ctx, canvas } = this;
    ctx.drawImage(this.gl, 0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    if (overlay) drawOverlay(ctx, canvas.width, canvas.height, overlay);
  }
}

/** overlay: { title, subtitle, legend: { title, colormap, min, max } | { title, categories: [v...] } | null } */
function drawOverlay(ctx, W, H, o) {
  const u = H / 720;
  ctx.save();
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 4 * u;
  ctx.fillStyle = '#e8eaf0';
  ctx.font = `600 ${18 * u}px system-ui, sans-serif`;
  if (o.title) ctx.fillText(o.title, 16 * u, 14 * u);
  ctx.font = `${16 * u}px system-ui, sans-serif`;
  ctx.fillStyle = '#ffb08a';
  if (o.subtitle) ctx.fillText(o.subtitle, 16 * u, 38 * u);
  const L = o.legend;
  if (L) {
    const x = 16 * u, w = 240 * u, y = H - 70 * u;
    ctx.fillStyle = '#e8eaf0';
    ctx.font = `600 ${14 * u}px system-ui, sans-serif`;
    ctx.fillText(L.title, x, y - 4 * u);
    ctx.shadowBlur = 0;
    if (L.categories) {
      let cx = x;
      ctx.font = `${13 * u}px system-ui, sans-serif`;
      for (const v of L.categories) {
        ctx.fillStyle = `rgb(${categorical(v).join(',')})`;
        ctx.fillRect(cx, y + 18 * u, 12 * u, 12 * u);
        ctx.fillStyle = '#e8eaf0';
        ctx.fillText(String(v), cx + 16 * u, y + 17 * u);
        cx += 22 * u + ctx.measureText(String(v)).width + 10 * u;
      }
    } else {
      const g = ctx.createLinearGradient(x, 0, x + w, 0), t = lut(L.colormap);
      for (let i = 0; i <= 16; i++) { const k = 3 * Math.round(i * 255 / 16); g.addColorStop(i / 16, `rgb(${t[k]},${t[k + 1]},${t[k + 2]})`); }
      ctx.fillStyle = g;
      ctx.fillRect(x, y + 18 * u, w, 12 * u);
      ctx.fillStyle = '#c8ccd8';
      ctx.font = `${12 * u}px system-ui, sans-serif`;
      ctx.fillText(L.min, x, y + 34 * u);
      const tw = ctx.measureText(L.max).width;
      ctx.fillText(L.max, x + w - tw, y + 34 * u);
    }
  }
  ctx.restore();
}

async function pickCodec(width, height, fps, bitrate) {
  // H.264 High profile, level chosen from the frame size
  const levels = ['640028', '640032', '640033', '640034'];
  for (const lv of levels) {
    const cfg = { codec: 'avc1.' + lv, width, height, bitrate, framerate: fps, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch { /* next */ }
  }
  return null;
}

export function canExportMP4() { return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'; }

/**
 * Frame-exact export.
 * opts: { compositor, fps, holdFrames, nSteps, gotoStep(i): Promise, renderFrame(videoFrameIndex), overlay(): object|null,
 *         onProgress(done, total), isCancelled(): bool, quality }
 */
export async function exportMovie(opts) {
  const { compositor, fps, holdFrames, nSteps } = opts;
  const { Muxer, ArrayBufferTarget } = await import(MUXER_URL);
  compositor.resize();
  compositor.lockSize = true;
  const { width, height } = compositor.canvas;
  const bitrate = Math.round(width * height * fps * (opts.quality || 0.2));
  const cfg = await pickCodec(width, height, fps, bitrate);
  if (!cfg) { compositor.lockSize = false; throw new Error(`H.264 non supporté par ce navigateur en ${width}×${height}`); }
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' });
  let encError = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { encError = e; } });
  enc.configure(cfg);
  const total = nSteps * holdFrames;
  let n = 0;
  try {
    for (let s = 0; s < nSteps; s++) {
      await opts.gotoStep(s);
      for (let k = 0; k < holdFrames; k++) {
        if (opts.isCancelled() || encError) break;
        opts.renderFrame(n);
        compositor.draw(opts.overlay());
        const vf = new VideoFrame(compositor.canvas, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) });
        enc.encode(vf, { keyFrame: n % (2 * fps) === 0 });
        vf.close();
        n++;
        while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
      }
      opts.onProgress(n, total);
      if (opts.isCancelled() || encError) break;
    }
    await enc.flush();
  } finally {
    compositor.lockSize = false;
    if (enc.state !== 'closed') enc.close();
  }
  if (encError) throw encError;
  if (n === 0) return null;
  muxer.finalize();
  return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), frames: n, width, height };
}

export class LiveRecorder {
  constructor(compositor) { this.comp = compositor; this.rec = null; }
  get active() { return !!this.rec; }
  start(fps) {
    this.comp.resize();
    this.comp.lockSize = true;
    const types = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    this.mime = types.find((t) => window.MediaRecorder?.isTypeSupported(t));
    if (!this.mime) throw new Error('MediaRecorder non disponible');
    const stream = this.comp.canvas.captureStream(fps);
    const { width, height } = this.comp.canvas;
    this.rec = new MediaRecorder(stream, { mimeType: this.mime, videoBitsPerSecond: Math.round(width * height * fps * 0.2) });
    this.chunks = [];
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(1000);
  }
  stop() {
    return new Promise((resolve) => {
      const rec = this.rec;
      rec.onstop = () => {
        this.comp.lockSize = false;
        resolve({ blob: new Blob(this.chunks, { type: this.mime.split(';')[0] }), ext: this.mime.startsWith('video/mp4') ? 'mp4' : 'webm' });
      };
      rec.stop();
      this.rec = null;
    });
  }
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
