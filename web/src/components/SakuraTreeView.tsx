import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import { triggerDownload } from '../utils/audioWav';
import {
  generateTreeParticles,
  paletteFor,
  SakuraTreeRenderer,
  TREE_THEME_OPTIONS,
  type TreePalette,
  type TreeQuality,
  type TreeStats,
  type TreeThemeId,
} from '../utils/sakuraTree';

const DEFAULT_VIEW = { yaw: 0.55, pitch: 0.12, dist: 15.2 };

function stageText(time: number, palette: TreePalette): string {
  if (time < 0.85) return 'SEED';
  if (time < 4.3) return 'BRANCHES';
  if (time < 6.6) return 'LEAVES';
  if (time < 8.0) return 'BLOOM';
  return `${palette.label.toUpperCase()} BLOOM`;
}

export const SakuraTreeView: React.FC = () => {
  const { theme } = useAruu();
  const [treeTheme, setTreeTheme] = useState<TreeThemeId>('auto');
  const [quality, setQuality] = useState<TreeQuality>(() => {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    return cores >= 8 ? 'high' : 'medium';
  });
  const [playing, setPlaying] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [full, setFull] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [glError, setGlError] = useState<string | null>(null);
  const [stats, setStats] = useState<TreeStats | null>(null);
  const [stage, setStage] = useState('SEED');
  const [season, setSeason] = useState('Neon Green');
  const [growth, setGrowth] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<SakuraTreeRenderer | null>(null);
  const rafRef = useRef<number>(0);
  const timeRef = useRef(0);
  const yawRef = useRef(DEFAULT_VIEW.yaw);
  const pitchRef = useRef(DEFAULT_VIEW.pitch);
  const distRef = useRef(DEFAULT_VIEW.dist);
  const lastRef = useRef(0);
  const uiTickRef = useRef(0);
  const dirtyRef = useRef(true);
  const visibleRef = useRef(true);
  const sizeRef = useRef({ w: 0, h: 0 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const pinchRef = useRef<number | null>(null);

  const cfgRef = useRef({ treeTheme, playing, autoRotate, speed, quality });
  cfgRef.current = { treeTheme, playing, autoRotate, speed, quality };

  // Create / recreate particle data + WebGL renderer whenever quality changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setGlError(null);
    let renderer: SakuraTreeRenderer | null = null;
    try {
      const { data, stats: st } = generateTreeParticles(quality);
      renderer = new SakuraTreeRenderer(canvas, data);
      rendererRef.current = renderer;
      setStats(st);
    } catch (err) {
      rendererRef.current = null;
      setGlError(err instanceof Error ? err.message : 'WebGL initialize nahi ho paya.');
    }
    dirtyRef.current = true;
    const onLost = (e: Event) => {
      e.preventDefault();
      setRetryKey((k) => k + 1);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      if (rendererRef.current === renderer) rendererRef.current = null;
      try {
        renderer?.dispose();
      } catch {
        /* ignore */
      }
    };
  }, [quality, retryKey]);

  // Pause rendering when the canvas scrolls out of view.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        visibleRef.current = entry ? entry.isIntersecting : true;
        if (visibleRef.current) dirtyRef.current = true;
      },
      { threshold: 0.02 }
    );
    io.observe(wrap);
    return () => io.disconnect();
  }, []);

  // Main render loop (mounted once).
  useEffect(() => {
    const loop = (now: number) => {
      rafRef.current = requestAnimationFrame(loop);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastRef.current) / 1000));
      lastRef.current = now;
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(1, Math.round(rect.width));
      const ch = Math.max(1, Math.round(rect.height));
      if (cw !== sizeRef.current.w || ch !== sizeRef.current.h) {
        sizeRef.current = { w: cw, h: ch };
        dirtyRef.current = true;
      }
      if (rect.width < 2 || rect.height < 2) return;

      const cfg = cfgRef.current;
      const active = visibleRef.current && !document.hidden;
      const advancing = active && cfg.playing;
      if (advancing) {
        timeRef.current += dt * cfg.speed;
        if (cfg.autoRotate && !dragRef.current) yawRef.current += dt * 0.1;
      }
      if (!active) return;
      if (!advancing && !dirtyRef.current) return;
      dirtyRef.current = false;

      const palette = paletteFor(cfg.treeTheme, timeRef.current);
      const dpr = Math.min(window.devicePixelRatio || 1, cfg.quality === 'low' ? 1.25 : 1.75);
      const renderer = rendererRef.current;
      if (renderer) {
        try {
          renderer.render({
            time: timeRef.current,
            yaw: yawRef.current,
            pitch: pitchRef.current,
            dist: distRef.current,
            palette,
            width: cw,
            height: ch,
            dpr,
          });
        } catch {
          /* keep loop alive */
        }
      }

      uiTickRef.current += dt;
      if (uiTickRef.current > 0.2) {
        uiTickRef.current = 0;
        setStage(stageText(timeRef.current, palette));
        setSeason(palette.label);
        setGrowth(Math.min(100, Math.round((timeRef.current / (stats?.growTime || 7.8)) * 100)));
      }
    };
    lastRef.current = performance.now();
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    dirtyRef.current = true;
  }, [treeTheme, autoRotate]);

  // -------------------------------------------------------------------------
  // Camera interaction: drag to orbit, wheel + pinch to zoom
  // -------------------------------------------------------------------------
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 1) {
      dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      pinchRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      dragRef.current = null;
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchRef.current && d > 0) {
        distRef.current = Math.max(8, Math.min(28, distRef.current * (pinchRef.current / d)));
        dirtyRef.current = true;
      }
      pinchRef.current = d;
      return;
    }
    const drag = dragRef.current;
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      yawRef.current -= dx * 0.006;
      pitchRef.current = Math.max(-0.32, Math.min(1.0, pitchRef.current + dy * 0.004));
      dirtyRef.current = true;
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (dragRef.current?.id === e.pointerId) dragRef.current = null;
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 1) {
      const [id, p] = Array.from(pointersRef.current.entries())[0];
      dragRef.current = { id, x: p.x, y: p.y };
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distRef.current = Math.max(8, Math.min(28, distRef.current * (1 + e.deltaY * 0.0012)));
      dirtyRef.current = true;
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const replay = useCallback(() => {
    timeRef.current = 0;
    setPlaying(true);
    setStage('SEED');
    setGrowth(0);
    dirtyRef.current = true;
  }, []);

  const resetView = useCallback(() => {
    yawRef.current = DEFAULT_VIEW.yaw;
    pitchRef.current = DEFAULT_VIEW.pitch;
    distRef.current = DEFAULT_VIEW.dist;
    dirtyRef.current = true;
  }, []);

  const downloadPng = useCallback(() => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;
    const rect = canvas.getBoundingClientRect();
    const cfg = cfgRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const palette = paletteFor(cfg.treeTheme, timeRef.current);
    try {
      renderer.render({
        time: timeRef.current,
        yaw: yawRef.current,
        pitch: pitchRef.current,
        dist: distRef.current,
        palette,
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
        dpr,
      });
    } catch {
      /* ignore */
    }
    canvas.toBlob((blob) => {
      if (blob) triggerDownload(blob, `aruu-particle-tree-${cfg.treeTheme}.png`);
    }, 'image/png');
  }, []);

  return (
    <div className="space-y-4">
      <div
        className={`rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 via-transparent to-pink-500/10 p-4 sm:p-5 space-y-4 ${
          full ? 'fixed inset-2 z-50 overflow-auto bg-[#05070b]' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
            <Sparkles className="w-3.5 h-3.5" />
            Live WebGL · Seed → Branches → Leaves → Bloom
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={replay}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Replay Grow
            </button>
            <button
              type="button"
              onClick={() => setFull((f) => !f)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-300 dark:border-white/15 inline-flex items-center gap-1.5"
              aria-label="Toggle fullscreen"
            >
              {full ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {full ? 'Exit' : 'Fullscreen'}
            </button>
          </div>
        </div>

        <div
          ref={wrapRef}
          className="relative rounded-2xl overflow-hidden border border-emerald-500/20 bg-black"
          style={{ height: full ? 'calc(100vh - 240px)' : 'clamp(360px, 62vh, 660px)', minHeight: 320 }}
        >
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endPointer}
            onPointerCancel={endPointer}
            onDoubleClick={resetView}
          />
          {/* Soft vignette + subtle scanline overlay */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 50% 62%, rgba(0,0,0,0) 42%, rgba(0,0,0,0.55) 100%), repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 1px, transparent 1px, transparent 3px)',
            }}
          />
          <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2 pointer-events-none">
            <div className="px-2.5 py-1 rounded-lg bg-black/45 backdrop-blur-sm border border-white/10 text-[11px] font-medium text-white/90">
              Growing from code ✦
            </div>
            <div className="px-2 py-1 rounded-lg bg-black/45 backdrop-blur-sm border border-emerald-400/25 text-[10px] font-mono text-emerald-200 whitespace-nowrap">
              {season}
            </div>
          </div>
          <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 pointer-events-none">
            <div className="px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur-sm border border-white/10 text-[10px] font-mono text-emerald-200 space-y-0.5">
              <div>
                STAGE: {stage} · {growth}%
              </div>
              <div className="text-white/55">
                {stats ? `${stats.total.toLocaleString()} particles` : 'preparing particles...'}
                {stats ? ` · wood ${stats.wood.toLocaleString()} · leaves ${stats.leaves.toLocaleString()}` : ''}
              </div>
            </div>
            <div className="px-2 py-1 rounded-lg bg-black/40 text-[10px] text-white/55 hidden sm:block">
              Drag rotate · Pinch/Wheel zoom · Double-tap reset view
            </div>
          </div>
          {/* Growth progress line */}
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-white/5 pointer-events-none">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-pink-400 to-fuchsia-400 transition-[width] duration-200"
              style={{ width: `${growth}%` }}
            />
          </div>
          {glError && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center bg-black/85">
              <div className="space-y-2 max-w-sm">
                <div className="text-sm font-semibold text-red-300">WebGL preview start nahi hua</div>
                <div className="text-xs text-white/60 break-words">{glError}</div>
                <button
                  type="button"
                  onClick={() => setRetryKey((k) => k + 1)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  Retry
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-3 space-y-2">
            <div className="text-xs font-bold">Season / Theme</div>
            <div className="flex flex-wrap gap-1.5">
              {TREE_THEME_OPTIONS.map((t) => {
                const active = treeTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTreeTheme(t.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border inline-flex items-center gap-1.5 ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                      style={{ background: t.swatch }}
                    />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5"
                style={{ backgroundColor: theme.primaryColor }}
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={resetView}
                className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset View
              </button>
              <button
                type="button"
                onClick={downloadPng}
                className="px-3 py-2 rounded-xl text-xs font-medium border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> PNG
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={autoRotate}
                  onChange={(e) => setAutoRotate(e.target.checked)}
                  className="accent-emerald-500"
                />
                Auto Rotate
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span className="text-slate-500">Speed</span>
                <select
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px]"
                >
                  <option value={0.5}>0.5x</option>
                  <option value={1}>1x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2x</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span className="text-slate-500">Quality</span>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as TreeQuality)}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
