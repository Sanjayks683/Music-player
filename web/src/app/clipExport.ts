/** Captures a live animated lyric clip (WebM VP9/VP8) by compositing all visible stage canvases onto an export buffer. */
export interface ClipExportOpts {
  root: HTMLElement;
  title?: string;
  durationSec?: number;
  maxEdge?: number;
  fps?: number;
  onProgress?: (pct: number) => void;
}

export function canExportClip(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

function pickMime(): string {
  for (const m of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return '';
}

export async function exportStageClip(opts: ClipExportOpts): Promise<{ ok: boolean; msg: string }> {
  if (!canExportClip()) return { ok: false, msg: 'Video clip recording is not supported on this WebView.' };
  const durMs = Math.max(3, Math.min(20, opts.durationSec ?? 10)) * 1000;
  const fps = opts.fps ?? 60;
  const rect = opts.root.getBoundingClientRect();
  const rw = Math.max(320, Math.round(rect.width)), rh = Math.max(200, Math.round(rect.height));
  const scale = Math.min(1.5, (opts.maxEdge ?? 1920) / Math.max(rw, rh));
  const out = document.createElement('canvas');
  out.width = Math.max(320, Math.round((rw * scale) / 2) * 2);
  out.height = Math.max(200, Math.round((rh * scale) / 2) * 2);
  const ctx = out.getContext('2d')!;
  const mime = pickMime();
  const stream = out.captureStream(fps);
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 10_000_000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  const start = performance.now();
  let stopped = false;
  let raf = 0;

  const paint = () => {
    if (stopped) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, out.width, out.height);
    const canvases = opts.root.querySelectorAll('canvas');
    for (const cv of canvases) {
      if (!cv.width || !cv.height) continue;
      const st = getComputedStyle(cv);
      if (st.visibility === 'hidden' || +st.opacity <= 0.01) continue;
      const parentOp = cv.parentElement ? parseFloat(getComputedStyle(cv.parentElement).opacity || '1') : 1;
      const op = Math.max(0, Math.min(1, parseFloat(st.opacity || '1') * parentOp));
      if (op <= 0.01) continue;
      ctx.globalAlpha = op;
      try { ctx.drawImage(cv, 0, 0, out.width, out.height); } catch { /* skip tainted or lost GL context */ }
    }
    ctx.globalAlpha = 1;
    const elapsed = performance.now() - start;
    opts.onProgress?.(Math.min(1, elapsed / durMs));
    if (elapsed < durMs) raf = requestAnimationFrame(paint);
  };

  return new Promise(resolve => {
    rec.onstop = () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: mime || 'video/webm' });
      const slug = (opts.title || 'afterglow-clip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'afterglow-clip';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      resolve({ ok: true, msg: `Saved ${slug}.webm (${(blob.size / 1024 / 1024).toFixed(1)} MB)` });
    };
    rec.onerror = () => {
      stopped = true;
      cancelAnimationFrame(raf);
      resolve({ ok: false, msg: 'Recording stopped unexpectedly.' });
    };
    rec.start(250);
    paint();
    window.setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, durMs + 60);
  });
}
