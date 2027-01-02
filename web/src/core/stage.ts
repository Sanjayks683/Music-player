/** Stacks the layers (background, cover, lyrics, rim light), runs the clock and hands every layer the same Frame. */
import { approach, clamp } from './anim';
import { BeatTracker } from './beat';
import { loadCover, loadTheme } from './catalog';
import { DEFAULT_COLORS } from './color';
import { FONTS, loadFontsFor } from './fonts';
import { clearShapes } from './layout';
import { cursorAt } from './timing';
import { LightPen } from '../pen/index';
import { Titles, type TitleInfo } from '../titles/index';
import { createScenery, type Gesture, type SceneryInstance } from '../scenery/index';
import { sectionEnergyAt, shiftPalette, signatureOf, transitionKeyframes } from './signature';
import { VocalAligner } from './vocal';
import { WordFX } from './wordfx';
import type { Colors, CoverInstance, Env, Frame, Pointer, RimInstance, Song, ThemeInstance } from './types';

/** Song position that runs monotonically between updates and absorbs drift smoothly without fast-forward jerks. */
export class SongClock {
  playing = false; speed = 1; private base = 0; private at = 0; private slew = 0; private slewDur = 1;
  private pending = 0; private pendingSign = 0; private lastSyncAt = -99;
  constructor(private clock = () => performance.now() / 1000) {}
  /** `age` = seconds since `pos` was true. `force` = true for track changes, seeks, and play/pause transitions. */
  sync(pos: number, playing: boolean, speed = 1, age = 0, force = true) {
    const now = this.clock(), sp = speed || 1, truth = Math.max(0, pos + (playing ? age * sp : 0));
    const have = this.get(now), d = truth - have, absD = Math.abs(d);
    const samePlay = playing && this.playing && Math.abs(sp - this.speed) <= 0.01;
    if (!samePlay || (force && absD > 0.25)) {
      this.base = truth; this.slew = 0; this.slewDur = 1; this.pending = 0; this.pendingSign = 0;
      this.at = now; this.playing = playing; this.speed = sp; this.lastSyncAt = now;
      return;
    }
    // Ignore tiny jitter and require two confirming readings on routine heartbeats so a single stale packet never jumps the song.
    if (!force) {
      if (absD < 0.12) { this.pending = 0; this.pendingSign = 0; return; }
      const sign = d > 0 ? 1 : -1;
      if (now - this.lastSyncAt > 8) this.pending = 0;
      this.lastSyncAt = now;
      if (sign === this.pendingSign) this.pending++; else { this.pendingSign = sign; this.pending = 1; }
      if (this.pending < 2) return;
      if (absD > 1.5) {
        this.base = truth; this.slew = 0; this.slewDur = 1; this.pending = 0; this.pendingSign = 0;
        this.at = now; this.playing = playing; this.speed = sp;
        return;
      }
    }
    // Converge gently at most ~10% faster or slower than real time (never a visible fast-forward jerk).
    this.pending = 0; this.pendingSign = 0;
    this.base = have; this.slew = d; this.slewDur = Math.max(0.8, absD / (0.1 * sp));
    this.at = now; this.playing = playing; this.speed = sp;
  }
  get(now = this.clock()) {
    const e = Math.max(0, now - this.at);
    return this.base + (this.playing ? e * this.speed : 0) + this.slew * clamp(e / this.slewDur);
  }
}

const layer = (z: number) => {
  const d = document.createElement('div');
  d.style.cssText = `position:absolute;inset:0;z-index:${z};overflow:hidden;contain:strict;transform:translate3d(0,0,0);backface-visibility:hidden`;
  return d;
};
export type Quality = '4k' | 'high' | 'auto' | 'save';

/** Neon has a wet street of its own: the scenery ends above it. */
const STREET = 'linear-gradient(#000 66%, transparent 80%)';
/** Styles that put words where captions go. They step up a little, or fade out above them where a smaller picture would show its edges. All others leave that place free. */
const ROOM: Record<string, 'step' | 'fade'> = { wall: 'step', money: 'step', notifications: 'step', messages: 'step', record: 'step', rose: 'step', branches: 'fade' };
export class Stage {
  readonly env: Env; readonly clock = new SongClock(); readonly beats = new BeatTracker();
  readonly pointer: Pointer = { x: 0, y: 0, down: false, power: 0 };
  song: Song | null = null; offset = 0; coverDim = 0.62; fps = 0; quality: Quality = 'auto'; themeId = ''; coverId = ''; cameraOn = true;
  /** Called after each drawn frame. */
  onFrame?: (f: Frame) => void;
  private camL = layer(0); private bg = layer(0); private auraL = document.createElement('div'); private coverL = layer(1); private sceneL = layer(2); private lyricL = layer(3); private fxL = layer(4); private titleL = layer(5); private rimL = layer(6); private penL = layer(7);
  private theme: ThemeInstance | null = null; private themeHost: HTMLElement | null = null; private cover: CoverInstance | null = null; private rim: RimInstance | null = null; private scene: SceneryInstance | null = null; private wordFx: WordFX; private posed = false; readonly titles: Titles; readonly pen: LightPen; /** Opening titles on or off. */ titlesOn = false; penOn = false; private depthOn = false; private lean = { gx: 0, gy: 0, bx: 0, by: 0, set: false }; private leaning = false; private veil = 1; private shiftX = 0; private shiftY = 0;
  private leaving: { i: ThemeInstance; h: HTMLElement; anim?: Animation; timer?: number } | null = null;
  private pendingTheme: { i: ThemeInstance; h: HTMLElement; tok: number } | null = null;
  private auraKey = ''; private lastBeat: Frame['beat'] | null = null; private baseColors: Colors = { ...DEFAULT_COLORS }; private camScale = 1; private camLast = '';
  private aligner = new VocalAligner();
  private postDraw = new Set<() => void>();
  private img: ImageBitmap | null = null; private raf = 0; private last = 0; private start = 0; private prevT = 0; private jumped = true; private themeJumped = false; private slow = 0; private calm = 20; private adapt = 1; private ro: ResizeObserver; private tok = 0; private ctok = 0; private idle = 0;
  /** Runs synchronously right after all WebGL2/2D layers draw a frame (before swap clears GL buffers). */
  addPostDraw(fn: () => void): () => void { this.postDraw.add(fn); return () => { this.postDraw.delete(fn); }; }

  constructor(readonly root: HTMLElement, init: Partial<Env> = {}) {
    if (getComputedStyle(root).position === 'static') root.style.position = 'relative'; root.style.overflow = 'hidden';
    this.auraL.style.cssText = 'position:absolute;inset:-18%;pointer-events:none;opacity:0;transform:translate3d(0,0,0);backface-visibility:hidden;transition:opacity 1.1s ease';
    this.bg.append(this.auraL);
    this.camL.append(this.bg, this.coverL, this.sceneL, this.lyricL, this.fxL, this.titleL);
    root.append(this.camL, this.rimL, this.penL);
    this.env = { w: root.clientWidth || 1, h: root.clientHeight || 1, dpr: 1, colors: { ...DEFAULT_COLORS }, font: FONTS[0], scale: 1, reduceMotion: false, preview: false, opts: {}, rim: { on: false, thickness: 0.5, glow: 0.8, gradient: 2, mode: 'sync' }, notch: null, tilt: { x: 0, y: 0 }, ...init };
    this.baseColors = { ...this.env.colors };
    this.wordFx = new WordFX(this.fxL, this.env); this.titles = new Titles(this.titleL, this.env); this.pen = new LightPen(this.penL, root, this.env, () => this.penOn && !this.env.preview); this.fxL.style.pointerEvents = this.titleL.style.pointerEvents = this.penL.style.pointerEvents = 'none';
    this.sizeDpr(); this.ro = new ResizeObserver(() => { const w = root.clientWidth, h = root.clientHeight; if (w && h && (w !== this.env.w || h !== this.env.h)) { this.env.w = w; this.env.h = h; this.sizeDpr(); this.restyle(); } }); this.ro.observe(root);
    const move = (e: PointerEvent, down: boolean) => { const r = root.getBoundingClientRect(); this.pointer.x = e.clientX - r.left; this.pointer.y = e.clientY - r.top; this.pointer.down = down; };
    root.addEventListener('pointerdown', e => move(e, true)); root.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' || this.pointer.down) move(e, true); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave'] as const) root.addEventListener(n, () => { this.pointer.down = false; });
  }
  private sizeDpr() {
    if (this.env.preview) { this.env.dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, 1.25)); return; }
    const dev = window.devicePixelRatio || 1, longEdge = Math.max(this.env.w, this.env.h, 1);
    // 4K Ultra supersamples up to 3840px on the longest edge (capped safely at 4096px / 3.5x DPR for GPU stability).
    if (this.quality === '4k') { const target = Math.min(3.5, 3840 / longEdge); this.env.dpr = Math.max(1, Math.min(Math.max(dev, target), 4096 / longEdge)); return; }
    const cap = this.quality === 'high' ? 2.5 : this.quality === 'save' ? 1 : 1.6;
    this.env.dpr = Math.max(0.75, Math.min(dev, cap) * (this.quality === 'auto' ? this.adapt : 1));
  }
  setQuality(q: Quality) { this.quality = q; this.adapt = 1; this.sizeDpr(); this.restyle(); }
  restyle() { clearShapes(); this.place(); this.theme?.restyle(); this.scene?.restyle(); this.wordFx.resize(); this.cover?.restyle(); this.rim?.restyle(); this.titles.restyle(); this.pen.restyle(); this.jumped = true; }
  private applyPalette() {
    const sig = this.env.sig;
    this.env.colors = !this.env.preview && sig ? shiftPalette(this.baseColors, sig.hueShift) : this.baseColors;
  }
  setColors(c: Colors) { this.baseColors = c; this.applyPalette(); this.auraKey = ''; this.updateAura(); this.restyle(); }
  setNotch(n: Env['notch']) { const o = this.env.notch; if (o === n || (o && n && o.x === n.x && o.y === n.y && o.w === n.w && o.h === n.h)) return; this.env.notch = n; this.restyle(); }
  setBackground(css: string) { this.bg.style.background = css; }
  private updateAura() {
    if (this.env.preview) { this.auraL.style.opacity = '0'; return; }
    const sig = this.env.sig;
    if (!sig) { this.auraL.style.opacity = '0'; this.auraKey = ''; return; }
    const key = `${sig.seed}|${this.env.colors.accent}`;
    if (key === this.auraKey) return;
    this.auraKey = key;
    const x1 = 22 + ((sig.seed >>> 0) % 56);
    const y1 = 18 + ((sig.seed >>> 6) % 52);
    const x2 = 100 - x1;
    const y2 = 100 - y1;
    this.auraL.style.background = `radial-gradient(56% 52% at ${x1}% ${y1}%, ${sig.auraA}cc, transparent 74%), radial-gradient(50% 48% at ${x2}% ${y2}%, ${sig.auraB}aa, transparent 74%)`;
  }
  private sceneMask = ''; want: Song | null = null; /** Something opaque lies on top: don't draw. */ held = false; private ftok = 0;
  /** Give the active and incoming styles the new song before waiting for its fonts. */
  async setSong(s: Song | null) {
    this.want = s;
    if (!s || s.id !== this.song?.id) this.aligner.reset(true);
    this.song = s; this.env.sig = signatureOf(s); this.applyPalette(); this.auraKey = ''; this.updateAura();
    this.pen.setSong(s ? `${s.title}|${s.artist}` : '');
    this.lyricL.lang = s?.lang || ''; this.theme?.setSong(s); this.pendingTheme?.i.setSong(s); this.scene?.setSong(s); this.wordFx.setSong(s); this.titles.setSong(s); this.jumped = true;
    if (s) {
      await loadFontsFor(s, this.env.font);
      if (this.want === s) this.restyle();
    }
  }
  async setFont(f: Env['font']) { const k = ++this.ftok; await loadFontsFor(this.song, f); if (k !== this.ftok) return; this.env.font = f; this.restyle(); }

  private dropLeaving() {
    const lv = this.leaving;
    if (!lv) return;
    this.leaving = null;
    if (lv.timer !== undefined) clearTimeout(lv.timer);
    lv.anim?.cancel();
    lv.i.destroy();
    lv.h.remove();
  }
  private dropPending() {
    const p = this.pendingTheme;
    if (!p) return;
    this.pendingTheme = null;
    p.i.destroy();
    p.h.remove();
  }

  /** Hardware-accelerated theme switch: warms up the incoming theme off-paint and freezes the outgoing GPU layer while crossfading. */
  async setTheme(id: string) {
    if (id === this.themeId) return;
    const tok = ++this.tok;
    this.themeId = id;
    this.place();
    this.dropPending();
    const mod = id ? await loadTheme(id) : null;
    if (tok !== this.tok) return;

    if (!mod) {
      this.dropLeaving();
      if (this.theme && this.themeHost) {
        this.theme.destroy();
        this.themeHost.remove();
      }
      this.theme = null;
      this.themeHost = null;
      return;
    }

    const h = layer(0);
    h.style.opacity = '0';
    h.style.visibility = 'hidden';
    h.style.willChange = 'transform, opacity';
    this.lyricL.append(h);

    const nextTheme = mod.create(h, this.env);
    nextTheme.setSong(this.song);
    this.pendingTheme = { i: nextTheme, h, tok };

    // When hidden behind a sheet or on first boot, swap immediately without animating.
    if (this.held || !this.start || this.env.preview) {
      this.commitTheme(tok, nextTheme, h, true);
      return;
    }

    // Stagger warm-up onto the next frame so shader compile & initial glyph bake complete before crossfade starts.
    requestAnimationFrame(() => {
      if (tok !== this.tok || this.pendingTheme?.tok !== tok) return;
      const now = performance.now() / 1000;
      const warmT = this.clock.get(now) + this.offset;
      const warmCur = cursorAt(this.song, warmT);
      const warmFrame: Frame = {
        t: warmT, dt: 0.016, now: now - this.start, playing: this.clock.playing,
        seeked: true, cur: warmCur, beat: this.lastBeat ?? this.beats.step(0, now, false, warmCur), pointer: this.pointer,
      };
      try { nextTheme.frame(warmFrame); } catch { /* will retry on live tick */ }
      requestAnimationFrame(() => {
        if (tok !== this.tok || this.pendingTheme?.tok !== tok) return;
        this.commitTheme(tok, nextTheme, h, false);
      });
    });
  }

  private commitTheme(tok: number, nextTheme: ThemeInstance, h: HTMLElement, instant: boolean) {
    if (tok !== this.tok) { nextTheme.destroy(); h.remove(); return; }
    this.pendingTheme = null;
    this.dropLeaving();

    const oldTheme = this.theme, oldHost = this.themeHost;
    this.theme = nextTheme;
    this.themeHost = h;
    this.themeJumped = true;
    h.style.visibility = '';

    if (instant || !oldTheme || !oldHost || this.env.reduceMotion) {
      if (oldTheme && oldHost) { oldTheme.destroy(); oldHost.remove(); }
      h.style.opacity = '1';
      h.style.transform = 'translate3d(0,0,0)';
      h.style.willChange = 'auto';
      return;
    }

    // Freeze the outgoing theme completely (no frame ticks!) and crossfade both GPU textures smoothly.
    const spec = transitionKeyframes(this.env.sig);
    oldHost.style.willChange = 'transform, opacity';
    const leaveAnim = oldHost.animate(spec.leave, { duration: spec.ms, easing: spec.easing, fill: 'forwards' });
    const enterAnim = h.animate(spec.enter, { duration: spec.ms, easing: spec.easing, fill: 'forwards' });

    const done = () => {
      if (this.leaving?.i === oldTheme) this.dropLeaving();
      if (this.themeHost === h) {
        h.style.opacity = '1';
        h.style.transform = 'translate3d(0,0,0)';
        h.style.willChange = 'auto';
        enterAnim.cancel();
      }
    };
    const timer = window.setTimeout(done, spec.ms + 40);
    this.leaving = { i: oldTheme, h: oldHost, anim: leaveAnim, timer };
    leaveAnim.onfinish = done;
  }

  async setCoverStyle(id: string) {
    if (id === this.coverId) return; const tok = ++this.ctok; this.coverId = id; const mod = id ? await loadCover(id) : null; if (tok !== this.ctok) return;
    const old = this.cover, oldH = this.coverL.lastElementChild as HTMLElement | null; this.cover = null;
    if (old && oldH) { oldH.style.willChange = 'opacity'; const a = oldH.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }); a.onfinish = () => { old.destroy(); oldH.remove(); }; }
    if (!mod) return; const h = layer(0); h.style.willChange = 'opacity'; this.coverL.append(h); this.cover = mod.create(h, this.env); this.cover.setCover(this.img); const ea = h.animate([{ opacity: 0 }, { opacity: 1 }], { duration: old ? 480 : 1, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }); ea.onfinish = () => { h.style.willChange = 'auto'; };
  }
  setCover(img: ImageBitmap | null) { this.img = img; this.cover?.setCover(img); this.titles.setCover(img); }
  setTrack(i: TitleInfo | null) { this.titles.setTrack(i); }
  async setRim(o: Partial<Env['rim']>) { Object.assign(this.env.rim, o); if (this.env.rim.on && !this.rim) { const m = await import('../rim/index'); if (this.env.rim.on && !this.rim) this.rim = m.createRim(this.rimL, this.env); } else if (!this.env.rim.on && this.rim) { this.rim.destroy(); this.rim = null; this.rimL.textContent = ''; } else this.rim?.restyle(); }

  /** Weather, sparks and gestures that act out the words behind any style. The Story style brings its own. */
  setScenery(on: boolean) { if (on === !!this.scene) return; if (on) { this.scene = createScenery(this.sceneL, this.env); this.scene.setSong(this.song); } else { this.scene?.destroy(); this.scene = null; this.sceneL.textContent = ''; this.pose(null); } this.jumped = true; }
  private pose(g: Gesture | null) {
    const st = this.lyricL.style, t = this.env.tilt, sx = this.shiftX, sy = this.shiftY;
    if (!g && !this.leaning && !sx && !sy) { if (this.posed) { st.translate = st.rotate = st.scale = ''; this.posed = false; } return; }
    this.posed = true;
    st.translate = `${((g?.x ?? 0) + t.x * 9 + sx).toFixed(2)}px ${((g?.y ?? 0) + t.y * 7 + sy).toFixed(2)}px`;
    st.rotate = g ? `${g.rot.toFixed(4)}rad` : '';
    st.scale = g ? g.scale.toFixed(4) : '';
  }
  /** Tilting the tablet slides the layers against each other, like looking through a window. */
  setDepth(on: boolean) { if (on === this.depthOn) return; this.depthOn = on; this.lean.set = false; if (on) window.addEventListener('deviceorientation', this.onLean); else window.removeEventListener('deviceorientation', this.onLean); }
  private onLean = (e: DeviceOrientationEvent) => { if (e.beta === null || e.gamma === null) return; const a = ((screen.orientation?.angle ?? 0) * Math.PI) / 180, l = this.lean; const R = Math.PI / 180, x = Math.asin(Math.sin(e.gamma * R) * Math.cos(e.beta * R)) / R, y = Math.atan2(Math.sin(e.beta * R), Math.cos(e.beta * R) * Math.cos(e.gamma * R)) / R; l.gx = x * Math.cos(a) + y * Math.sin(a); l.gy = y * Math.cos(a) - x * Math.sin(a); if (!l.set) { l.bx = l.gx; l.by = l.gy; l.set = true; } };
  private leanStep(dt: number) {
    const l = this.lean, t = this.env.tilt, live = this.depthOn && l.set && !this.env.reduceMotion;
    // The resting position follows slowly, so any way of holding it is "straight" after a few seconds.
    if (live) { l.bx = approach(l.bx, l.gx, dt, 2.6); l.by = approach(l.by, l.gy, dt, 2.6); } const x = live ? clamp((l.gx - l.bx) / 16, -1, 1) : 0, y = live ? clamp((l.gy - l.by) / 16, -1, 1) : 0; t.x = approach(t.x, x, dt, 0.07); t.y = approach(t.y, y, dt, 0.07);
    const sx = this.shiftX, sy = this.shiftY, on = Math.abs(t.x) + Math.abs(t.y) > 0.004 || sx !== 0 || sy !== 0;
    if (!on) { if (this.leaning) { t.x = t.y = 0; this.leaning = false; for (const e of [this.coverL, this.sceneL, this.fxL, this.titleL]) e.style.translate = e.style.scale = ''; } return; }
    this.leaning = true;
    const m = (e: HTMLElement, k: number, z: string) => { e.style.translate = `${(t.x * k + sx).toFixed(2)}px ${(t.y * k * 0.8 + sy).toFixed(2)}px`; e.style.scale = z; };
    const coverScale = Math.abs(t.x) + Math.abs(t.y) > 0.004 ? '1.045' : (sx || sy ? '1.014' : '');
    const sceneScale = Math.abs(t.x) + Math.abs(t.y) > 0.004 ? '1.025' : (sx || sy ? '1.014' : '');
    m(this.coverL, -26, coverScale); m(this.sceneL, -13, sceneScale); m(this.fxL, 10, ''); m(this.titleL, 16, '');
  }
  /** Burn-in protection via GPU translate (never mutates layout `inset`). */
  setShift(x: number, y: number) { this.shiftX = x; this.shiftY = y; }
  private lifted = false; private room = 0;
  /** Make room for the controls at the bottom. */
  setLift(on: boolean) { this.lifted = on; this.lyricL.style.transition = 'transform .55s cubic-bezier(.22,1,.36,1)'; this.place(); }
  /** Keep this many px at the bottom free of words, for captions. */
  setRoom(px: number) { if (px !== this.room) { this.room = px; this.place(); } }
  private place() {
    const p = this.env.h > this.env.w, st = this.lyricL.style, how = this.room > 0 && !this.lifted ? ROOM[this.themeId] : undefined, k = how === 'step' ? 1 - this.room / this.env.h : 1, t = this.lifted ? `translate3d(0,${p ? -10 : -16}%,0) scale(${p ? 0.88 : 0.68})` : k < 1 ? `translate3d(0,${((k - 1) * 50).toFixed(2)}%,0) scale(${k.toFixed(4)})` : 'translate3d(0,0,0)';
    if (st.transform !== t) st.transform = t; const m = how === 'fade' ? `linear-gradient(#000 calc(100% - ${this.room + 70}px), transparent calc(100% - ${this.room + 10}px))` : ''; if (st.maskImage !== m) st.maskImage = m;
  }
  private rest = 0; private resting = false;
  /** Resting (paused on the lock screen): lyrics fade away, the cover sinks into the dark, and drawing nearly stops. */
  setResting(on: boolean) { if (on === this.resting) return; this.resting = on; this.rest = 0; this.lyricL.style.transition = 'transform .55s cubic-bezier(.22,1,.36,1), opacity 1.1s ease'; this.coverL.style.transition = this.sceneL.style.transition = this.fxL.style.transition = 'opacity 1.1s ease'; this.sceneL.style.opacity = this.fxL.style.opacity = on ? '0' : '1'; this.lyricL.style.opacity = on ? '0' : String(this.veil); this.titleL.style.opacity = on ? '0' : '1'; this.coverL.style.opacity = on ? '.3' : '1'; if (!on) { this.jumped = true; setTimeout(() => { if (!this.resting) this.lyricL.style.transition = 'transform .55s cubic-bezier(.22,1,.36,1)'; }, 1150); } }

  /** Draw one frame at song time `t`. The harness calls this directly; run() calls it from the display. */
  tick(t: number, dt: number, now: number, playing: boolean) {
    let rawT = t + this.offset; const so = this.song; if (so?.sync === 'title' && so.duration > 0 && rawT > so.duration) rawT %= so.duration; const seeked = this.jumped || Math.abs(rawT - this.prevT) > 0.4 + dt * 2; const themeSeeked = seeked || this.themeJumped; this.jumped = false; this.themeJumped = false; this.prevT = rawT;
    const p = this.pointer; p.power = approach(p.power, p.down ? 1 : 0, dt, p.down ? 0.06 : 0.18);
    this.leanStep(dt); const rawCur = cursorAt(this.song, rawT), beat = this.beats.step(dt, now, playing, rawCur);
    const lyricT = this.aligner.step(this.song, rawT, dt, playing, seeked, this.beats.live, this.beats.vocal);
    const cur = Math.abs(lyricT - rawT) > 0.002 ? cursorAt(this.song, lyricT) : rawCur;
    const f: Frame = { t: lyricT, dt, now, playing, seeked, cur, beat, pointer: p }; this.lastBeat = beat;
    if (this.resting) this.rest += dt; const awake = !this.resting || this.rest < 1.2;
    if (awake) {
      const sig = this.env.sig;
      if (this.cameraOn && !this.env.preview && !this.env.reduceMotion && !this.resting && !this.lifted && f.playing) {
        const secE = sectionEnergyAt(this.song, t);
        const punch = sig?.pulseStyle === 'staccato' ? 0.022 : sig?.pulseStyle === 'snappy' ? 0.017 : sig?.pulseStyle === 'elastic' ? 0.013 : 0.008;
        const target = 1 + beat.pulse * punch * secE;
        this.camScale = approach(this.camScale, target, dt, beat.pulse > 0.35 ? 0.035 : 0.14);
        const ct = this.camScale > 1.0008 ? `scale(${this.camScale.toFixed(4)}) translate3d(0,0,0)` : 'translate3d(0,0,0)';
        if (ct !== this.camLast) { this.camLast = ct; this.camL.style.transform = ct; }
      } else if (this.camLast !== 'translate3d(0,0,0)') {
        this.camScale = 1; this.camLast = 'translate3d(0,0,0)'; this.camL.style.transform = this.camLast;
      }
      if (sig && !this.env.preview) {
        const op = this.resting ? 0 : (this.themeId ? sig.auraOpacity * (0.85 + beat.pulse * 0.25) : sig.auraOpacity * 0.65);
        this.auraL.style.opacity = op.toFixed(3);
        if (!this.env.reduceMotion) {
          const drift = now * 0.14 * sig.driftSpeed;
          const ax = Math.cos(drift + sig.driftAngle) * 4.2;
          const ay = Math.sin(drift * 0.8 + sig.driftAngle) * 3.4;
          const sc = 1.0 + beat.pulse * (sig.pulseStyle === 'staccato' ? 0.045 : sig.pulseStyle === 'snappy' ? 0.035 : 0.022);
          this.auraL.style.transform = `translate3d(${ax.toFixed(2)}%,${ay.toFixed(2)}%,0) scale(${sc.toFixed(4)})`;
        }
      }
      this.cover?.frame(f, this.themeId ? this.coverDim : 0);
      const own = this.themeId === 'story';
      if (this.scene) { this.sceneL.style.visibility = own ? 'hidden' : ''; const m = this.themeId === 'neon' ? STREET : ''; if (this.sceneMask !== m) { this.sceneMask = m; this.sceneL.style.maskImage = m; } this.pose(own ? null : this.scene.frame(f)); } else this.pose(null);
      this.wordFx.frame(f, !!this.scene && !own && !!this.themeId && !this.lifted);
      this.theme?.frame(themeSeeked && !seeked ? { ...f, seeked: true } : f);
      const v = this.titles.frame(f, this.titlesOn && !!this.themeId);
      if (Math.abs(v - this.veil) > 0.004) { this.veil = v; this.lyricL.style.setProperty('opacity', this.resting ? '0' : v.toFixed(3)); }
    }
    this.pen.frame(f); this.rim?.frame(f);
    if (this.postDraw.size) for (const fn of this.postDraw) fn();
    this.onFrame?.(f);
  }
  /** Only a handful of GL contexts may be open at once (8 on Android, shared by the app and the lock screen). Rebuild a layer whose context was taken. */
  private heal() {
    const lost = (l: HTMLElement) => [...l.querySelectorAll('canvas')].some(c => c.width > 1 && c.getContext('webgl2')?.isContextLost());
    if (this.scene && lost(this.sceneL)) { this.setScenery(false); this.setScenery(true); } if (this.rim && lost(this.rimL)) { this.rim.destroy(); this.rim = null; this.rimL.textContent = ''; void this.setRim({}); }
    if (this.cover && lost(this.coverL)) { const id = this.coverId; this.coverId = ''; void this.setCoverStyle(id).catch(console.error); } if (this.theme && lost(this.lyricL)) { const id = this.themeId; this.themeId = ''; void this.setTheme(id).catch(console.error); }
  }
  run() {
    if (this.raf || this.held) return; this.heal(); this.start ||= performance.now() / 1000; this.last = performance.now() / 1000; let median = 0.012, frames = 0;
    const loop = () => {
      this.raf = requestAnimationFrame(loop); const now = performance.now() / 1000, raw = now - this.last;
      this.idle = this.clock.playing || this.pointer.power > 0.02 || this.pen.busy || this.postDraw.size > 0 ? 0 : this.idle + raw;
      const cap = this.idle > 6 ? (this.resting ? 12 : 24) : this.fps; if (cap && raw < 1 / cap - 0.003) return; this.last = now;
      this.tick(this.clock.get(now), clamp(raw, 0, 0.1), now - this.start, this.clock.playing);
      // Too slow for the panel in Automatic mode? Draw fewer pixels rather than drop frames (4K Ultra & High stay locked).
      if (this.quality === 'auto' && (!cap || cap >= 50)) { median += Math.sign(raw - median) * 0.0004; if (++frames > 120 && median > 0.0215 && this.adapt > 0.62 && now - this.slow > 3) { this.adapt *= 0.86; this.slow = now; frames = 0; median = 0.012; this.sizeDpr(); this.restyle(); }
        // Smooth again for a while: win the sharpness back, more patiently each time it did not last.
        else if (this.adapt < 1 && frames > 120 && median < 0.018 && now - this.slow > this.calm) { this.calm *= 2; this.adapt = Math.min(1, this.adapt / 0.86); this.slow = now; frames = 0; this.sizeDpr(); this.restyle(); } }
    }; this.raf = requestAnimationFrame(loop);
  }
  pause() { cancelAnimationFrame(this.raf); this.raf = 0; }
  destroy() { this.pause(); this.tok++; this.ctok++; this.dropPending(); this.dropLeaving(); this.setDepth(false); this.pen.destroy(); this.ro.disconnect(); this.theme?.destroy(); this.cover?.destroy(); this.rim?.destroy(); this.scene?.destroy(); this.wordFx.destroy(); this.root.textContent = ''; }
}
