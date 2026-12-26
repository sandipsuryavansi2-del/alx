import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush,
  Camera,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Palette,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import { triggerDownload } from '../utils/audioWav';
import {
  drawRevealFrame,
  layersToFinalCanvas,
  prepareRevealLayers,
  REVEAL_DURATION,
  revealStageLabel,
  type RevealLayers,
  type SketchStyleId,
} from '../utils/sketchReveal';

interface SourceImage {
  data: ImageData;
  width: number;
  height: number;
  name: string;
  previewUrl: string;
}

const MAX_DIM = 1280;

function pickRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* ignore */
    }
  }
  return '';
}

export const SketchStudioView: React.FC = () => {
  const { theme } = useAruu();
  const [source, setSource] = useState<SourceImage | null>(null);
  const [style, setStyle] = useState<SketchStyleId>('anime');
  const [strength, setStrength] = useState(6);
  const [contrast, setContrast] = useState(1.15);
  const [progress, setProgress] = useState(0);
  const [processing, setProcessing] = useState(false);

  // Drawing-process animation state (Color Art style)
  const [animReady, setAnimReady] = useState(false);
  const [animPlaying, setAnimPlaying] = useState(false);
  const [animProgress, setAnimProgress] = useState(0);
  const [animStage, setAnimStage] = useState('PAPER');
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(false);
  const [boil, setBoil] = useState(true);
  const [flipbook, setFlipbook] = useState(true);

  // Video export state
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const jobRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const layersRef = useRef<RevealLayers | null>(null);
  const animRafRef = useRef(0);
  const animRef = useRef({
    playing: false,
    progress: 0,
    last: 0,
    lastUi: 0,
    frame: 0,
  });
  const animCfgRef = useRef({ speed, loop, boil, flipbook });
  animCfgRef.current = { speed, loop, boil, flipbook };
  const exportingRef = useRef(false);
  const exportRecRef = useRef<MediaRecorder | null>(null);
  const exportStreamRef = useRef<MediaStream | null>(null);
  const exportRafRef = useRef(0);
  const exportTimerRef = useRef(0);
  const sourceRef = useRef<SourceImage | null>(null);
  sourceRef.current = source;

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        setSource({
          data: ctx.getImageData(0, 0, w, h),
          width: w,
          height: h,
          name: file.name || 'camera-photo.jpg',
          previewUrl: raw,
        });
        setExportMsg(null);
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = '';
  };

  // -------------------------------------------------------------------------
  // Classic sketch renderer (pencil / charcoal / edge) — progressive rows
  // -------------------------------------------------------------------------
  const renderSketch = (animate: boolean) => {
    if (!source) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const job = ++jobRef.current;
    canvas.width = source.width;
    canvas.height = source.height;
    setProcessing(true);
    setProgress(0);

    // Lazy import keeps the row-based progressive renderer intact and avoids
    // recomputing everything up-front on slow devices.
    const gray = new Uint8ClampedArray(source.width * source.height);
    {
      const d = source.data.data;
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        gray[p] = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
      }
    }
    const inverted = new Uint8ClampedArray(gray.length);
    for (let i = 0; i < gray.length; i++) inverted[i] = 255 - gray[i];

    const blurGray = (src: Uint8ClampedArray, w: number, h: number, radius: number) => {
      if (radius <= 0) return src.slice();
      const tmp = new Uint8ClampedArray(src.length);
      const out = new Uint8ClampedArray(src.length);
      const win = radius * 2 + 1;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = 0;
        for (let x = -radius; x <= radius; x++) sum += src[row + Math.min(w - 1, Math.max(0, x))];
        for (let x = 0; x < w; x++) {
          tmp[row + x] = sum / win;
          sum += src[row + Math.min(w - 1, x + radius + 1)] - src[row + Math.max(0, x - radius)];
        }
      }
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let y = -radius; y <= radius; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (let y = 0; y < h; y++) {
          out[y * w + x] = sum / win;
          sum += tmp[Math.min(h - 1, y + radius + 1) * w + x] - tmp[Math.max(0, y - radius) * w + x];
        }
      }
      return out;
    };

    const sobelEdges = (g: Uint8ClampedArray, w: number, h: number) => {
      const out = new Uint8ClampedArray(g.length);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          const gx =
            -g[i - w - 1] + g[i - w + 1] - 2 * g[i - 1] + 2 * g[i + 1] - g[i + w - 1] + g[i + w + 1];
          const gy =
            -g[i - w - 1] - 2 * g[i - w] - g[i - w + 1] + g[i + w - 1] + 2 * g[i + w] + g[i + w + 1];
          out[i] = Math.min(255, Math.hypot(gx, gy));
        }
      }
      return out;
    };

    const blurred =
      style === 'edge' ? null : blurGray(inverted, source.width, source.height, Math.max(1, Math.round(strength)));
    const edges = style === 'edge' ? sobelEdges(gray, source.width, source.height) : null;
    const out = new ImageData(source.width, source.height);
    const chunk = Math.max(24, Math.round(source.height / 55));
    let y = 0;

    const step = () => {
      if (jobRef.current !== job) return;
      const y0 = y;
      const end = Math.min(source.height, y + chunk);
      for (; y < end; y++) {
        for (let x = 0; x < source.width; x++) {
          const idx = y * source.width + x;
          let v: number;
          if (style === 'edge') {
            v = 255 - (edges ? edges[idx] : 0);
          } else {
            const g = gray[idx];
            const b = blurred ? blurred[idx] : 0;
            v = b >= 255 ? 255 : Math.min(255, (g * 255) / (255 - b));
            if (style === 'charcoal') v = Math.min(255, v * 0.8);
          }
          v = ((v / 255 - 0.5) * contrast + 0.5) * 255;
          v = Math.max(0, Math.min(255, v));
          const o = idx * 4;
          out.data[o] = v;
          out.data[o + 1] = v;
          out.data[o + 2] = v;
          out.data[o + 3] = 255;
        }
      }
      ctx.putImageData(out, 0, 0, 0, y0, source.width, end - y0);
      setProgress(Math.round((end / source.height) * 100));
      if (end < source.height) {
        if (animate) requestAnimationFrame(step);
        else step();
      } else {
        setProcessing(false);
        setProgress(100);
      }
    };

    if (animate) requestAnimationFrame(step);
    else step();
  };

  // -------------------------------------------------------------------------
  // Drawing-process animation loop (shared by preview)
  // -------------------------------------------------------------------------
  const runAnim = useCallback((fromProgress?: number) => {
    const layers = layersRef.current;
    if (!layers) return;
    const st = animRef.current;
    cancelAnimationFrame(animRafRef.current);
    if (fromProgress !== undefined) st.progress = fromProgress;
    if (st.progress >= 1) st.progress = 0;
    st.playing = true;
    st.last = performance.now();
    st.lastUi = 0;
    st.frame = 0;
    setAnimPlaying(true);

    const tick = (now: number) => {
      const l = layersRef.current;
      if (!l || !st.playing) return;
      animRafRef.current = requestAnimationFrame(tick);
      const dt = Math.min(0.06, Math.max(0, (now - st.last) / 1000));
      st.last = now;
      const cfg = animCfgRef.current;
      st.progress += (dt * cfg.speed) / REVEAL_DURATION;
      if (st.progress >= 1) {
        if (cfg.loop) {
          st.progress = 0;
        } else {
          st.progress = 1;
          st.playing = false;
          setAnimPlaying(false);
        }
      }
      st.frame++;
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) {
        drawRevealFrame(ctx, l, st.progress, {
          boil: st.playing && st.progress < 1 && cfg.boil && Math.floor(now / 110) % 2 === 1,
          flipbook: cfg.flipbook,
        });
      }
      if (now - st.lastUi > 90 || !st.playing) {
        st.lastUi = now;
        setAnimProgress(st.progress);
        setAnimStage(revealStageLabel(st.progress));
      }
    };
    animRafRef.current = requestAnimationFrame(tick);
  }, []);

  const pauseAnim = useCallback(() => {
    const st = animRef.current;
    st.playing = false;
    cancelAnimationFrame(animRafRef.current);
    setAnimPlaying(false);
  }, []);

  const drawStaticFrame = useCallback((p: number) => {
    const layers = layersRef.current;
    const ctx = canvasRef.current?.getContext('2d');
    if (!layers || !ctx) return;
    const cfg = animCfgRef.current;
    drawRevealFrame(ctx, layers, p, { boil: false, flipbook: cfg.flipbook });
  }, []);

  // -------------------------------------------------------------------------
  // Anime / Color illustration renderer + drawing-process animation layers
  // -------------------------------------------------------------------------
  const renderIllustration = (src: SourceImage, renderStyle: SketchStyleId) => {
    const job = ++jobRef.current;
    setProcessing(true);
    setProgress(0);
    setAnimReady(false);
    setAnimProgress(0);
    setAnimStage('PAPER');
    const label = renderStyle === 'anime' ? 'Anime' : 'Color Art';
    window.setTimeout(() => {
      if (jobRef.current !== job) return;
      setProgress(12);
      window.setTimeout(() => {
        if (jobRef.current !== job) return;
        setProgress(38);
        window.setTimeout(() => {
          if (jobRef.current !== job) return;
          try {
            const layers = prepareRevealLayers(src.data, strength, contrast, 780, renderStyle);
            if (jobRef.current !== job) return;
            layersRef.current = layers;
            const canvas = canvasRef.current;
            if (canvas) {
              canvas.width = layers.width;
              canvas.height = layers.height;
            }
            setProgress(100);
            setProcessing(false);
            setAnimReady(true);
            drawStaticFrame(0);
            runAnim(0);
          } catch (err) {
            if (jobRef.current !== job) return;
            setProcessing(false);
            setProgress(0);
            setExportMsg(err instanceof Error ? `${label} failed: ${err.message}` : `${label} failed.`);
          }
        }, 40);
      }, 40);
    }, 40);
  };

  // -------------------------------------------------------------------------
  // Abort helpers
  // -------------------------------------------------------------------------
  const abortExport = useCallback(() => {
    exportingRef.current = false;
    cancelAnimationFrame(exportRafRef.current);
    window.clearTimeout(exportTimerRef.current);
    const rec = exportRecRef.current;
    exportRecRef.current = null;
    if (rec) {
      try {
        rec.onstop = null;
        rec.ondataavailable = null;
        if (rec.state !== 'inactive') rec.stop();
      } catch {
        /* ignore */
      }
    }
    const stream = exportStreamRef.current;
    exportStreamRef.current = null;
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    setExporting(false);
    setExportPct(0);
  }, []);

  // Re-run processing whenever photo/style/tuning changes.
  useEffect(() => {
    if (!source) return;
    jobRef.current++;
    layersRef.current = null;
    animRef.current.playing = false;
    cancelAnimationFrame(animRafRef.current);
    setAnimPlaying(false);
    setAnimReady(false);
    setAnimProgress(0);
    if (exportingRef.current) abortExport();
    setExportMsg(null);
    const timer = window.setTimeout(() => {
      if (style === 'anime' || style === 'color') renderIllustration(source, style);
      else renderSketch(true);
    }, 140);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, style, strength, contrast]);

  // Redraw paused frame when flipbook style toggles.
  useEffect(() => {
    if ((style !== 'anime' && style !== 'color') || !animReady || animPlaying) return;
    drawStaticFrame(animRef.current.progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipbook, style, animReady, animPlaying]);

  // Cleanup everything on unmount.
  useEffect(() => {
    return () => {
      jobRef.current++;
      animRef.current.playing = false;
      cancelAnimationFrame(animRafRef.current);
      cancelAnimationFrame(exportRafRef.current);
      window.clearTimeout(exportTimerRef.current);
      const rec = exportRecRef.current;
      if (rec) {
        try {
          rec.onstop = null;
          rec.ondataavailable = null;
          if (rec.state !== 'inactive') rec.stop();
        } catch {
          /* ignore */
        }
      }
      exportRecRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Downloads / export
  // -------------------------------------------------------------------------
  const handleDownload = () => {
    const base = (source?.name || 'aruu').replace(/\.[^.]+$/, '');
    if (style === 'anime' || style === 'color') {
      const layers = layersRef.current;
      if (!layers) return;
      const finalCanvas = layersToFinalCanvas(layers);
      finalCanvas.toBlob((blob) => {
        if (blob) {
          triggerDownload(
            blob,
            `${base}-${style === 'anime' ? 'anime' : 'color-illustration'}.png`
          );
        }
      }, 'image/png');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      triggerDownload(blob, `${base}-sketch.png`);
    }, 'image/png');
  };

  const exportVideo = () => {
    const layers = layersRef.current;
    if (!layers || processing || exportingRef.current) return;
    if (typeof MediaRecorder === 'undefined') {
      setExportMsg('Is WebView me video export (MediaRecorder) supported nahi hai. PNG download use karo.');
      return;
    }
    pauseAnim();
    const out = document.createElement('canvas');
    out.width = layers.width;
    out.height = layers.height;
    const octx = out.getContext('2d');
    if (!octx) return;
    let stream: MediaStream;
    try {
      if (typeof out.captureStream !== 'function') throw new Error('captureStream unavailable');
      stream = out.captureStream(30);
    } catch {
      setExportMsg('Video capture is device/WebView par available nahi hai. PNG download use karo.');
      return;
    }
    const mime = pickRecorderMime();
    let rec: MediaRecorder;
    try {
      rec = mime
        ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 })
        : new MediaRecorder(stream);
    } catch (err) {
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      setExportMsg(err instanceof Error ? err.message : 'Recorder start nahi hua.');
      return;
    }

    const chunks: Blob[] = [];
    const cfg = animCfgRef.current;
    const exportSpeed = Math.max(0.5, Math.min(2, cfg.speed || 1));
    const totalMs = (REVEAL_DURATION * 1000) / exportSpeed;
    const base = (sourceRef.current?.name || 'aruu').replace(/\.[^.]+$/, '');
    const keepBoil = cfg.boil;
    const keepFlipbook = cfg.flipbook;

    exportingRef.current = true;
    exportRecRef.current = rec;
    exportStreamRef.current = stream;
    setExporting(true);
    setExportPct(0);
    setExportMsg(null);

    rec.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onstop = () => {
      exportingRef.current = false;
      exportRecRef.current = null;
      exportStreamRef.current = null;
      setExporting(false);
      setExportPct(100);
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      if (chunks.length > 0) {
        const blob = new Blob(chunks, { type: mime || 'video/webm' });
        triggerDownload(blob, `${base}-drawing-process.webm`);
        setExportMsg(
          `Drawing Process video ready (${(blob.size / 1024).toFixed(0)} KB · WebM) — Downloads me save ho gayi.`
        );
      } else {
        setExportMsg('Recording khali rahi — dobara try karo ya PNG download use karo.');
      }
    };

    const start = performance.now();
    const exportTick = (now: number) => {
      if (!exportingRef.current) return;
      const p = Math.min(1, Math.max(0, (now - start) / totalMs));
      drawRevealFrame(octx, layers, p, {
        boil: keepBoil && Math.floor(p * 40) % 2 === 1,
        flipbook: keepFlipbook,
      });
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) {
        drawRevealFrame(ctx, layers, p, {
          boil: keepBoil && Math.floor(p * 40) % 2 === 1,
          flipbook: keepFlipbook,
        });
      }
      setExportPct(Math.round(p * 100));
      setAnimProgress(p);
      setAnimStage(revealStageLabel(p));
      if (p < 1) {
        exportRafRef.current = requestAnimationFrame(exportTick);
      } else {
        setAnimPlaying(false);
        exportTimerRef.current = window.setTimeout(() => {
          const r = exportRecRef.current;
          try {
            if (r && r.state !== 'inactive') r.stop();
          } catch {
            exportingRef.current = false;
            setExporting(false);
            setExportMsg('Recording stop nahi hui — dobara try karo.');
          }
        }, 240);
      }
    };

    try {
      drawRevealFrame(octx, layers, 0, { boil: false, flipbook: keepFlipbook });
      rec.start(200);
      exportRafRef.current = requestAnimationFrame(exportTick);
    } catch (err) {
      exportingRef.current = false;
      exportRecRef.current = null;
      setExporting(false);
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      setExportMsg(err instanceof Error ? err.message : 'Export start nahi hua.');
    }
  };

  const togglePlay = () => {
    if (animPlaying) {
      pauseAnim();
    } else {
      runAnim(undefined);
    }
  };

  const reset = () => {
    jobRef.current++;
    pauseAnim();
    if (exportingRef.current) abortExport();
    layersRef.current = null;
    setAnimReady(false);
    setAnimProgress(0);
    setAnimStage('PAPER');
    setExportMsg(null);
    setSource(null);
    setProgress(0);
    setProcessing(false);
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const isAnime = style === 'anime';
  const isIllustration = isAnime || style === 'color';
  const isColor = isIllustration;
  const overallProgress = isIllustration && animReady ? Math.round(animProgress * 100) : progress;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/10 via-transparent to-cyan-500/10 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold inline-flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-fuchsia-500" />
              Photo → Anime &amp; Sketch Studio
            </h2>
            <p className="text-xs text-slate-500">
              Photo ko <span className="font-semibold text-fuchsia-500">Anime illustration</span> me
              badlo (clean ink outlines + cel shading + vibrant colors) — ya Pencil, Charcoal, Edge
              sketch aur Color Art try karo. Drawing-process animation + WebM video export ke saath,
              sab kuch phone par offline.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileInput}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileInput}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300 inline-flex items-center gap-1.5"
            >
              <ImagePlus className="w-4 h-4" /> Upload Photo
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1.5"
            >
              <Camera className="w-4 h-4" /> Camera
            </button>
          </div>
        </div>

        {!source ? (
          <div className="py-16 text-center space-y-2 border-2 border-dashed border-fuchsia-500/25 rounded-2xl">
            <Palette className="w-10 h-10 mx-auto text-fuchsia-500/60" />
            <div className="text-sm font-medium">Photo upload karo ya camera se lo</div>
            <div className="text-xs text-slate-500">
              Default <span className="font-semibold text-fuchsia-500">Anime</span> style photo ko
              anime illustration me convert karta hai (drawing-process animation + PNG/WebM export).
              Pencil, Charcoal, Edge aur Color Art bhi available hain.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_330px] gap-4">
            <div className="rounded-2xl border border-fuchsia-500/30 bg-slate-950 p-2 space-y-2 min-w-0">
              <div className="relative flex items-center justify-center min-h-[280px] max-h-[62vh] overflow-auto">
                <canvas
                  ref={canvasRef}
                  className="max-w-full h-auto rounded-xl bg-white"
                  style={{ imageRendering: 'auto' }}
                />
                {processing && (
                  <div className="absolute top-2 left-2 right-2 flex items-center gap-2 px-2 py-1 rounded-lg bg-black/70 text-[11px] text-fuchsia-200 font-mono">
                    <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-400 animate-ping" />
                    {isAnime
                      ? 'Anime illustration ban rahi hai...'
                      : isColor
                        ? 'Color illustration ban rahi hai...'
                        : 'Sketching...'}{' '}
                    {progress}%
                  </div>
                )}
                {isColor && animReady && !processing && (
                  <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="px-2 py-1 rounded-lg bg-black/70 text-[10px] font-mono text-fuchsia-200 inline-flex items-center gap-1.5">
                      <Film className="w-3 h-3" />
                      {animStage} · {Math.round(animProgress * 100)}%
                    </div>
                    {animPlaying ? (
                      <div className="px-2 py-1 rounded-lg bg-black/70 text-[10px] font-mono text-emerald-300 animate-pulse">
                        ● DRAWING
                      </div>
                    ) : animProgress >= 1 ? (
                      <div className="px-2 py-1 rounded-lg bg-black/70 text-[10px] font-mono text-amber-200">
                        FINAL FRAME
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-[width] duration-100"
                  style={{
                    width: `${overallProgress}%`,
                    background: `linear-gradient(90deg, ${theme.primaryColor}, ${theme.accentColor})`,
                  }}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-3.5 space-y-3">
                <div className="text-xs font-bold">Art Style</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'anime', label: 'Anime', icon: <Sparkles className="w-3.5 h-3.5" /> },
                      { id: 'pencil', label: 'Pencil', icon: <Pencil className="w-3.5 h-3.5" /> },
                      { id: 'charcoal', label: 'Charcoal', icon: <Brush className="w-3.5 h-3.5" /> },
                      { id: 'edge', label: 'Edge', icon: <ScanLine className="w-3.5 h-3.5" /> },
                      {
                        id: 'color',
                        label: 'Color Art',
                        icon: <Palette className="w-3.5 h-3.5" />,
                      },
                    ] as Array<{ id: SketchStyleId; label: string; icon: React.ReactNode }>
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStyle(s.id)}
                      title={
                        s.id === 'anime'
                          ? 'Photo → anime illustration: clean ink outlines, cel shading, vibrant colors'
                          : undefined
                      }
                      className={`px-2 py-2 rounded-xl text-[11px] font-medium border inline-flex items-center justify-center gap-1 ${
                        s.id === 'anime' ? 'col-span-2' : ''
                      } ${
                        style === s.id
                          ? s.id === 'anime'
                            ? 'border-fuchsia-500 bg-gradient-to-r from-fuchsia-500/20 to-cyan-500/15 text-fuchsia-600 dark:text-fuchsia-200 font-semibold'
                            : 'border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300'
                          : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {s.icon}
                      {s.label}
                      {s.id === 'anime' && (
                        <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-fuchsia-500/20 text-fuchsia-600 dark:text-fuchsia-300">
                          AI Look
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <label className="block text-xs space-y-1">
                  <span className="flex justify-between text-slate-500">
                    <span>{isColor ? 'Outline Strength' : 'Pencil Strength'}</span>
                    <span className="font-mono tabular-nums">{strength}</span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    value={strength}
                    onChange={(e) => setStrength(Number(e.target.value))}
                    className="w-full accent-fuchsia-500"
                  />
                </label>

                <label className="block text-xs space-y-1">
                  <span className="flex justify-between text-slate-500">
                    <span>Contrast</span>
                    <span className="font-mono tabular-nums">{contrast.toFixed(2)}</span>
                  </span>
                  <input
                    type="range"
                    min={0.6}
                    max={2}
                    step={0.05}
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="w-full accent-cyan-500"
                  />
                </label>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={processing || (isColor && !animReady) || exporting}
                    className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    style={{ backgroundColor: theme.primaryColor }}
                  >
                    <Download className="w-3.5 h-3.5" />{' '}
                    {isAnime ? 'Download Anime PNG' : 'Download PNG'}
                  </button>
                  <button
                    type="button"
                    onClick={reset}
                    disabled={exporting}
                    className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset
                  </button>
                </div>
              </div>

              {isColor && (
                <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/[0.04] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold inline-flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5 text-cyan-500" /> Drawing Process
                    </div>
                    <span className="text-[10px] font-mono text-slate-500">
                      {animStage} · {Math.round(animProgress * 100)}%
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={togglePlay}
                      disabled={!animReady || processing || exporting}
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40"
                      style={{ backgroundColor: theme.primaryColor }}
                    >
                      {animPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {animPlaying ? 'Pause' : animProgress >= 1 ? 'Play Again' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() => runAnim(0)}
                      disabled={!animReady || processing || exporting}
                      className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Replay
                    </button>
                    <select
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                      disabled={exporting}
                      className="px-2 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px]"
                      aria-label="Animation speed"
                    >
                      <option value={0.5}>0.5x</option>
                      <option value={1}>1x</option>
                      <option value={1.5}>1.5x</option>
                      <option value={2}>2x</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={loop}
                        onChange={(e) => setLoop(e.target.checked)}
                        className="accent-cyan-500"
                      />
                      Loop
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={boil}
                        onChange={(e) => setBoil(e.target.checked)}
                        className="accent-cyan-500"
                      />
                      Line Boil
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={flipbook}
                        onChange={(e) => setFlipbook(e.target.checked)}
                        className="accent-cyan-500"
                      />
                      Flipbook Pages
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={exportVideo}
                    disabled={!animReady || processing || exporting}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold border border-cyan-500/50 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                  >
                    {exporting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Film className="w-3.5 h-3.5" />
                    )}
                    {exporting ? `Recording... ${exportPct}%` : 'Export Drawing Process Video (WebM)'}
                  </button>
                  {exportMsg && (
                    <div className="text-[11px] text-slate-500 leading-relaxed break-words">{exportMsg}</div>
                  )}
                  <div className="text-[10px] text-slate-500 leading-relaxed">
                    Timeline: blank paper → clean line-art → shading →{' '}
                    {isAnime ? 'anime cel colors' : 'color wash'} → final illustration. Video WebM
                    me export hoti hai (Downloads/ARUU AI folder).
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
                <div className="px-3 py-1.5 text-[11px] font-medium text-slate-500 bg-slate-100 dark:bg-white/5">
                  Original
                </div>
                <img src={source.previewUrl} alt="Original" className="w-full max-h-40 object-contain bg-slate-900" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
