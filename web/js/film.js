// Movie making:
//  - exportMovie(): frame-exact MP4 (H.264, WebCodecs + mp4-muxer) or animated GIF (gifenc), stepping through the time steps
//  - LiveRecorder: real-time capture of what is on screen (MediaRecorder, MP4 or WebM)
// Both record a composite canvas = WebGL canvas + optional overlay (dataset, step, color legend).
import { lut, categorical } from './colormaps.js';

const MUXER_URL = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/+esm';
const GIFENC_URL = 'https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm';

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
  const fg = o.light ? '#15171d' : '#e8eaf0', muted = o.light ? '#3a3f4c' : '#c8ccd8';
  ctx.shadowColor = o.light ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 4 * u;
  ctx.fillStyle = fg;
  ctx.font = `600 ${18 * u}px system-ui, sans-serif`;
  if (o.title) ctx.fillText(o.title, 16 * u, 14 * u);
  ctx.font = `${16 * u}px system-ui, sans-serif`;
  ctx.fillStyle = o.light ? '#c4501c' : '#ffb08a';
  if (o.subtitle) ctx.fillText(o.subtitle, 16 * u, 38 * u);
  const L = o.legend;
  if (L) {
    const x = 16 * u, w = 240 * u, y = H - 70 * u;
    ctx.fillStyle = fg;
    ctx.font = `600 ${14 * u}px system-ui, sans-serif`;
    ctx.fillText(L.title, x, y - 4 * u);
    ctx.shadowBlur = 0;
    if (L.categories) {
      let cx = x;
      ctx.font = `${13 * u}px system-ui, sans-serif`;
      for (const v of L.categories) {
        ctx.fillStyle = `rgb(${categorical(v).join(',')})`;
        ctx.fillRect(cx, y + 18 * u, 12 * u, 12 * u);
        ctx.fillStyle = fg;
        ctx.fillText(String(v), cx + 16 * u, y + 17 * u);
        cx += 22 * u + ctx.measureText(String(v)).width + 10 * u;
      }
    } else {
      const g = ctx.createLinearGradient(x, 0, x + w, 0), t = lut(L.colormap);
      for (let i = 0; i <= 16; i++) { const k = 3 * Math.round(i * 255 / 16); g.addColorStop(i / 16, `rgb(${t[k]},${t[k + 1]},${t[k + 2]})`); }
      ctx.fillStyle = g;
      ctx.fillRect(x, y + 18 * u, w, 12 * u);
      ctx.fillStyle = muted;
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

/** H.264 encoder writing an MP4 file in memory */
async function mp4Sink(width, height, fps, quality) {
  const { Muxer, ArrayBufferTarget } = await import(MUXER_URL);
  const bitrate = Math.round(width * height * fps * (quality || 0.2));
  const cfg = await pickCodec(width, height, fps, bitrate);
  if (!cfg) throw new Error(`H.264 non supporté par ce navigateur en ${width}×${height}`);
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' });
  let error = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { error = e; } });
  enc.configure(cfg);
  return {
    get error() { return error; },
    async add(canvas, n) {
      const vf = new VideoFrame(canvas, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: n % (2 * fps) === 0 });
      vf.close();
      while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
    },
    async finish(n) {
      await enc.flush();
      enc.close();
      if (error) throw error;
      if (!n) return null;
      muxer.finalize();
      return new Blob([muxer.target.buffer], { type: 'video/mp4' });
    },
    close() { if (enc.state !== 'closed') enc.close(); },
  };
}

/** animated GIF: each frame is downscaled to width×height and quantized to its own 256-colour palette */
async function gifSink(width, height, fps) {
  const { GIFEncoder, quantize, applyPalette } = await import(GIFENC_URL);
  const gif = GIFEncoder();
  const small = document.createElement('canvas');
  small.width = width; small.height = height;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  // GIF delays are in 1/100 s: accumulate so that the average frame rate is exact
  const cs = (n) => Math.round(n * 100 / fps);
  return {
    error: null,
    async add(canvas, n) {
      ctx.drawImage(canvas, 0, 0, width, height);
      const { data } = ctx.getImageData(0, 0, width, height);
      const palette = quantize(data, 256);
      gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: 10 * (cs(n + 1) - cs(n)) });
      if (n % 4 === 3) await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
    },
    async finish(n) {
      if (!n) return null;
      gif.finish();
      return new Blob([gif.bytesView()], { type: 'image/gif' });
    },
    close() {},
  };
}

/** GIF players clamp delays below 2/100 s: 50 images/s at most */
export const GIF_MAX_FPS = 50;

/**
 * Frame-exact export.
 * opts: { format: 'mp4'|'gif', compositor, fps, holdFrames, nSteps, gotoStep(i): Promise, renderFrame(videoFrameIndex),
 *         overlay(): object|null, onProgress(done, total), isCancelled(): bool, quality (mp4), gifWidth (gif, 0 = window) }
 */
export async function exportMovie(opts) {
  const { compositor, fps, holdFrames, nSteps } = opts;
  const gif = opts.format === 'gif';
  compositor.resize();
  compositor.lockSize = true;
  let { width, height } = compositor.canvas;
  if (gif && opts.gifWidth && opts.gifWidth < width) {
    height = Math.max(2, Math.round(height * opts.gifWidth / width));
    width = opts.gifWidth;
  }
  let sink;
  try {
    sink = gif ? await gifSink(width, height, fps) : await mp4Sink(width, height, fps, opts.quality);
  } catch (e) { compositor.lockSize = false; throw e; }
  const total = nSteps * holdFrames;
  let n = 0, blob = null;
  try {
    for (let s = 0; s < nSteps; s++) {
      await opts.gotoStep(s);
      for (let k = 0; k < holdFrames; k++) {
        if (opts.isCancelled() || sink.error) break;
        opts.renderFrame(n);
        compositor.draw(opts.overlay());
        await sink.add(compositor.canvas, n);
        n++;
      }
      opts.onProgress(n, total);
      if (opts.isCancelled() || sink.error) break;
    }
    blob = await sink.finish(n);
  } finally {
    compositor.lockSize = false;
    sink.close();
  }
  if (!blob) return null;
  return { blob, frames: n, width, height, ext: gif ? 'gif' : 'mp4' };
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
