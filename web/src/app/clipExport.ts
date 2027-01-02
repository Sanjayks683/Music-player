/**
 * Captures a live animated lyric clip (WebM VP9/VP8) by compositing visible stage canvases synchronously
 * right after Stage.tick() draws them — preventing blank WebGL2 frames when preserveDrawingBuffer is false.
 * Supports full-screen and 9:16 vertical crop, plus native Android saving & sharing via saveNative.
 */
export type ClipAspect = 'full' | 'vertical';

export interface PostDrawHost {
  addPostDraw(fn: () => void): () => void;
}

export interface ClipExportOpts {
  root: HTMLElement;
  stage?: PostDrawHost;
  title?: string;
  artist?: string;
  aspect?: ClipAspect;
  durationSec?: number;
  maxEdge?: number;
  fps?: number;
  share?: boolean;
  saveNative?: (blob: Blob, filename: string, mime: string, share: boolean) => Promise<{ ok: boolean; msg: string }>;
  onProgress?: (pct: number) => void;
}

export function canExportClip(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export function clipFilename(title?: string, aspect: ClipAspect = 'full'): string {
  const slug = (title || 'afterglow-clip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'afterglow-clip';
  return aspect === 'vertical' ? `${slug}-9x16.webm` : `${slug}.webm`;
}

/** Output pixel dimensions (even numbers for video encoders). */
export function clipDimensions(rw: number, rh: number, aspect: ClipAspect = 'full', maxEdge = 1280): { w: number; h: number } {
  const even = (n: number) => Math.max(320, Math.round(n / 2) * 2);
  if (aspect === 'vertical') {
    const h = even(Math.min(1920, Math.max(720, maxEdge)));
    const w = even((h * 9) / 16);
    return { w, h };
  }
  const cw = Math.max(320, Math.round(rw)), ch = Math.max(200, Math.round(rh));
  const scale = Math.min(1.5, maxEdge / Math.max(cw, ch));
  return { w: even(cw * scale), h: even(ch * scale) };
}

/** Center cover-crop source rect from (sw, sh) into destination aspect (dw, dh) without stretching. */
export function computeCrop(sw: number, sh: number, dw: number, dh: number): { sx: number; sy: number; sw: number; sh: number } {
  if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return { sx: 0, sy: 0, sw: Math.max(1, sw), sh: Math.max(1, sh) };
  const srcA = sw / sh, dstA = dw / dh;
  if (Math.abs(srcA - dstA) < 0.005) return { sx: 0, sy: 0, sw, sh };
  if (srcA > dstA) {
    const cw = sh * dstA;
    return { sx: (sw - cw) / 2, sy: 0, sw: cw, sh };
  }
  const ch = sw / dstA;
  return { sx: 0, sy: (sh - ch) / 2, sw, sh: ch };
}

function pickMime(): string {
  for (const m of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

function effectiveOpacity(el: HTMLElement, stopAt: HTMLElement): number {
  let op = 1;
  let cur: HTMLElement | null = el;
  while (cur && cur !== stopAt) {
    const st = getComputedStyle(cur);
    if (st.visibility === 'hidden' || st.display === 'none') return 0;
    op *= parseFloat(st.opacity || '1');
    if (op <= 0.01) return 0;
    cur = cur.parentElement;
  }
  return Math.max(0, Math.min(1, op));
}

export async function exportStageClip(opts: ClipExportOpts): Promise<{ ok: boolean; msg: string }> {
  if (!canExportClip()) return { ok: false, msg: 'Video clip recording is not supported on this WebView.' };
  const aspect: ClipAspect = opts.aspect ?? 'full';
  const durMs = Math.max(3, Math.min(20, opts.durationSec ?? 10)) * 1000;
  const fps = opts.fps ?? 30;
  const rect = opts.root.getBoundingClientRect();
  const dim = clipDimensions(rect.width || 1280, rect.height || 720, aspect, opts.maxEdge ?? 1280);
  const out = document.createElement('canvas');
  out.width = dim.w;
  out.height = dim.h;
  const ctx = out.getContext('2d');
  if (!ctx) return { ok: false, msg: 'Could not initialize video canvas.' };
  const mime = pickMime();
  const stream = out.captureStream(fps);
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5_000_000 } : { videoBitsPerSecond: 5_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  const start = performance.now();
  const caption = aspect === 'vertical' ? [opts.title?.trim(), opts.artist?.trim()].filter(Boolean).join(' · ') : '';
  let stopped = false;
  let raf = 0;
  let unsub: (() => void) | null = null;
  let stopTimer = 0;

  const paint = () => {
    if (stopped) return;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, out.width, out.height);
    const canvases = opts.root.querySelectorAll('canvas');
    for (const cv of canvases) {
      if (!cv.width || !cv.height) continue;
      const op = effectiveOpacity(cv, opts.root);
      if (op <= 0.01) continue;
      const c = computeCrop(cv.width, cv.height, out.width, out.height);
      ctx.globalAlpha = op;
      try {
        ctx.drawImage(cv, c.sx, c.sy, c.sw, c.sh, 0, 0, out.width, out.height);
      } catch {
        /* skip tainted or lost GL context */
      }
    }
    ctx.globalAlpha = 1;
    if (caption) {
      const fs = Math.round(out.width * 0.032);
      ctx.save();
      ctx.font = `500 ${fs}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = Math.round(fs * 0.5);
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.fillText(caption.slice(0, 64), out.width / 2, out.height - Math.round(out.height * 0.038), out.width * 0.88);
      ctx.restore();
    }
    const elapsed = performance.now() - start;
    opts.onProgress?.(Math.min(1, elapsed / durMs));
    if (elapsed >= durMs && rec.state === 'recording') {
      rec.stop();
    }
  };

  const cleanup = () => {
    stopped = true;
    clearTimeout(stopTimer);
    cancelAnimationFrame(raf);
    unsub?.();
    unsub = null;
    stream.getTracks().forEach(t => t.stop());
  };

  return new Promise(resolve => {
    rec.onstop = async () => {
      cleanup();
      const type = mime || 'video/webm';
      const blob = new Blob(chunks, { type });
      if (!blob.size) {
        resolve({ ok: false, msg: 'Recorded clip was empty.' });
        return;
      }
      const filename = clipFilename(opts.title, aspect);
      if (opts.saveNative) {
        opts.onProgress?.(1);
        try {
          resolve(await opts.saveNative(blob, filename, type.split(';')[0], !!opts.share));
        } catch {
          resolve({ ok: false, msg: 'Could not save clip to Movies.' });
        }
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      resolve({ ok: true, msg: `Saved ${filename} (${(blob.size / 1024 / 1024).toFixed(1)} MB)` });
    };
    rec.onerror = () => {
      cleanup();
      resolve({ ok: false, msg: 'Recording stopped unexpectedly.' });
    };
    rec.start(250);
    paint();
    if (opts.stage) {
      unsub = opts.stage.addPostDraw(paint);
    } else {
      const loop = () => {
        if (stopped) return;
        paint();
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }
    stopTimer = window.setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, durMs + 120);
  });
}
