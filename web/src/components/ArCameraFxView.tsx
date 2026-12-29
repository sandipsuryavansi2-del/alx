import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Download,
  Eye,
  Hand,
  ImagePlus,
  Loader2,
  ScanLine,
  Square,
  Video,
  Wand2,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import { triggerDownload } from '../utils/audioWav';
import {
  AR_THEMES,
  drawArOverlay,
  type ArFaceResult,
  type ArHandResult,
  type ArThemeId,
} from '../utils/arOverlay';

const VISION_BASE = '/aruu/vision';

interface MpLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

interface MpFaceResult {
  faceLandmarks: MpLandmark[][];
}

interface MpHandResult {
  landmarks: MpLandmark[][];
  handedness?: Array<Array<{ categoryName?: string; displayName?: string; score?: number }>>;
  handednesses?: Array<Array<{ categoryName?: string; displayName?: string; score?: number }>>;
}

interface MpLandmarker {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): unknown;
  detect(image: HTMLImageElement): unknown;
  setOptions(options: { runningMode?: 'IMAGE' | 'VIDEO' }): Promise<void>;
  close(): void;
}

interface VisionBundle {
  FilesetResolver: {
    forVisionTasks(basePath?: string): Promise<{ wasmLoaderPath: string; wasmBinaryPath: string }>;
  };
  FaceLandmarker: {
    createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<MpLandmarker>;
  };
  HandLandmarker: {
    createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<MpLandmarker>;
  };
}

let visionBundlePromise: Promise<VisionBundle> | null = null;

function loadVisionBundle(): Promise<VisionBundle> {
  if (!visionBundlePromise) {
    visionBundlePromise = import(/* @vite-ignore */ `${VISION_BASE}/vision_bundle.mjs`) as unknown as Promise<VisionBundle>;
    visionBundlePromise.catch(() => {
      visionBundlePromise = null;
    });
  }
  return visionBundlePromise;
}

async function createLandmarker(
  factory: (delegate: 'GPU' | 'CPU') => Promise<MpLandmarker>
): Promise<MpLandmarker> {
  try {
    return await factory('GPU');
  } catch (err) {
    console.warn('[AR] GPU delegate failed, falling back to CPU:', err);
    return await factory('CPU');
  }
}

type Phase = 'loading' | 'ready' | 'starting' | 'running' | 'image' | 'error';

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

export const ArCameraFxView: React.FC = () => {
  const { theme } = useAruu();
  const [phase, setPhase] = useState<Phase>('loading');
  const [status, setStatus] = useState('Offline AI vision models load ho rahe hain...');
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [themeId, setThemeId] = useState<ArThemeId>('violet');
  const [showSkull, setShowSkull] = useState(true);
  const [showHands, setShowHands] = useState(true);
  const [showHud, setShowHud] = useState(true);
  const [mirror, setMirror] = useState(true);
  const [intensity, setIntensity] = useState(1);

  const [aspect, setAspect] = useState(4 / 3);
  const [previewMode, setPreviewMode] = useState<'camera' | 'image'>('camera');
  const [recording, setRecording] = useState(false);
  const [fps, setFps] = useState(0);
  const [counts, setCounts] = useState({ faces: 0, hands: 0 });
  const [hasResult, setHasResult] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const outputRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const faceRef = useRef<MpLandmarker | null>(null);
  const handRef = useRef<MpLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const runningRef = useRef(false);
  const startingRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingRef = useRef(false);
  const faceResRef = useRef<ArFaceResult | null>(null);
  const handResRef = useRef<ArHandResult | null>(null);

  const optsRef = useRef({ showSkull, showHands, showHud, themeId, mirror, intensity });
  optsRef.current = { showSkull, showHands, showHud, themeId, mirror, intensity };

  // -------------------------------------------------------------------------
  // Load offline MediaPipe runtime + models once
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    const localFace: { current: MpLandmarker | null } = { current: null };
    const localHand: { current: MpLandmarker | null } = { current: null };

    (async () => {
      setPhase('loading');
      setError(null);
      setStatus('Offline AI vision models load ho rahe hain (face + hand landmarks)...');
      try {
        const vision = await loadVisionBundle();
        if (cancelled) return;
        const fileset = await vision.FilesetResolver.forVisionTasks(`${VISION_BASE}/wasm`);
        if (cancelled) return;

        const face = await createLandmarker((delegate) =>
          vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: `${VISION_BASE}/face_landmarker.task`,
              delegate,
            },
            runningMode: 'VIDEO',
            numFaces: 2,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
          })
        );
        localFace.current = face;
        if (cancelled) {
          face.close();
          return;
        }
        setStatus('Face model ready. Hand model load ho raha hai...');

        const hand = await createLandmarker((delegate) =>
          vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: `${VISION_BASE}/hand_landmarker.task`,
              delegate,
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.45,
            minHandPresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          })
        );
        localHand.current = hand;
        if (cancelled) {
          face.close();
          hand.close();
          return;
        }
        faceRef.current = face;
        handRef.current = hand;
        setPhase('ready');
        setStatus('AI models ready. Camera ON karo ya photo upload karke effect lagao.');
      } catch (err) {
        if (cancelled) return;
        console.warn('[AR] model load failed', err);
        try {
          localFace.current?.close();
        } catch {
          /* ignore */
        }
        try {
          localHand.current?.close();
        } catch {
          /* ignore */
        }
        setPhase('error');
        setError(err instanceof Error ? err.message : String(err));
        setStatus('Vision models load nahi ho paye.');
      }
    })();

    return () => {
      cancelled = true;
      runningRef.current = false;
      cancelAnimationFrame(rafRef.current);
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.onstop = null;
          recorderRef.current.stop();
        }
      } catch {
        /* ignore */
      }
      recorderRef.current = null;
      recordingRef.current = false;
      try {
        recStreamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      recStreamRef.current = null;
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      streamRef.current = null;
      const v = videoRef.current;
      if (v) {
        try {
          v.pause();
        } catch {
          /* ignore */
        }
        v.srcObject = null;
      }
      try {
        localFace.current?.close();
      } catch {
        /* ignore */
      }
      try {
        localHand.current?.close();
      } catch {
        /* ignore */
      }
      if (faceRef.current === localFace.current) faceRef.current = null;
      if (handRef.current === localHand.current) handRef.current = null;
    };
  }, [reloadKey]);

  const stopRecordingInternal = useCallback((save: boolean) => {
    const rec = recorderRef.current;
    recorderRef.current = null;
    recordingRef.current = false;
    try {
      if (rec && rec.state !== 'inactive') {
        if (!save) rec.onstop = null;
        rec.stop();
      }
    } catch {
      /* ignore */
    }
  }, []);

  const stopCamera = useCallback(() => {
    runningRef.current = false;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (recordingRef.current) stopRecordingInternal(true);
    const stream = streamRef.current;
    streamRef.current = null;
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    const v = videoRef.current;
    if (v) {
      try {
        v.pause();
      } catch {
        /* ignore */
      }
      v.srcObject = null;
    }
    faceResRef.current = null;
    handResRef.current = null;
    setFps(0);
    setPhase((p) => (p === 'running' || p === 'starting' ? 'ready' : p));
    setStatus('Camera band ho gaya.');
  }, [stopRecordingInternal]);

  // -------------------------------------------------------------------------
  // Camera preview + live detection loop
  // -------------------------------------------------------------------------
  const startCamera = useCallback(async () => {
    if (startingRef.current || runningRef.current) return;
    const face = faceRef.current;
    const hand = handRef.current;
    if (!face || !hand) {
      setStatus('Models abhi ready nahi hain — thoda wait karo.');
      return;
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setError('Is WebView me camera stream (getUserMedia) available nahi hai. Photo upload wala option use karo.');
      setPhase('error');
      return;
    }
    startingRef.current = true;
    setError(null);
    setPhase('starting');
    setStatus('Camera permission maang raha hoon...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'user' },
          // 640×480 keeps MediaPipe inference + overlay compositing light enough for a
          // smooth ~30fps overlay on phones (960×720 was dropping to 8-12 fps).
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 24, max: 30 },
        },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      const overlay = overlayRef.current;
      const output = outputRef.current;
      if (!video || !overlay || !output) throw new Error('Preview elements missing');

      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      // Wait briefly for video dimensions.
      if (!video.videoWidth) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          video.addEventListener('loadedmetadata', done, { once: true });
          window.setTimeout(done, 1200);
        });
      }
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;
      const scale = Math.min(1, 640 / Math.max(vw, vh));
      const cw = Math.max(2, Math.round(vw * scale));
      const ch = Math.max(2, Math.round(vh * scale));
      overlay.width = cw;
      overlay.height = ch;
      output.width = cw;
      output.height = ch;
      setAspect(vw / vh);
      setPreviewMode('camera');

      try {
        await face.setOptions({ runningMode: 'VIDEO' });
        await hand.setOptions({ runningMode: 'VIDEO' });
      } catch {
        /* keep going; detect errors are handled below */
      }

      runningRef.current = true;
      startingRef.current = false;
      setPhase('running');
      setStatus('Live! Chehre ke saamne skull aur haath dikhao — tracking automatic hai.');
      faceResRef.current = null;
      handResRef.current = null;
      setHasResult(false);

      let lastFaceAt = 0;
      let lastHandAt = 0;
      let lastDrawAt = 0;
      let lastVideoTime = -1;
      let lastTs = 0;
      let drawCount = 0;
      let fpsWindowStart = performance.now();
      let fpsVal = 0;
      let lastStatsAt = 0;

      const loop = (now: number) => {
        if (!runningRef.current) return;
        rafRef.current = requestAnimationFrame(loop);
        const v = videoRef.current;
        const ov = overlayRef.current;
        if (!v || !ov || v.readyState < 2) return;
        const f = faceRef.current;
        const h = handRef.current;
        if (!f || !h) return;
        const w = ov.width;
        const hgt = ov.height;

        // Detection is staggered: face ≈ every 44ms, hand ≈ every 84ms, and never both in
        // the same frame when both are due (the second one runs on the next animation frame).
        // Previously both detectForVideo calls ran synchronously in one tick, blocking the
        // main thread for 80-150ms and dropping the overlay to ~8 fps.
        if (v.currentTime !== lastVideoTime) {
          const wantFace = optsRef.current.showSkull;
          const wantHand = optsRef.current.showHands;
          const faceDue = wantFace && now - lastFaceAt >= 44;
          const handDue = wantHand && now - lastHandAt >= 84;
          if (faceDue || handDue) {
            lastVideoTime = v.currentTime;
            const runFace = faceDue;
            const runHand = handDue && !faceDue;
            const ts = Math.max(lastTs + 1, Math.round(now));
            lastTs = ts;
            try {
              if (runFace) {
                lastFaceAt = now;
                const fr = f.detectForVideo(v, ts) as MpFaceResult;
                faceResRef.current = { faceLandmarks: fr?.faceLandmarks || [] };
                if ((fr?.faceLandmarks?.length || 0) > 0) setHasResult(true);
              }
              if (runHand) {
                lastHandAt = now;
                const hr = h.detectForVideo(v, ts) as MpHandResult;
                handResRef.current = {
                  landmarks: hr?.landmarks || [],
                  handedness: hr?.handedness,
                  handednesses: hr?.handednesses,
                };
                if ((hr?.landmarks?.length || 0) > 0) setHasResult(true);
              }
            } catch (e) {
              console.warn('[AR] detect error', e);
            }
          }
        }

        if (now - lastDrawAt < 26) return;
        lastDrawAt = now;
        // FPS reflects the actual overlay frame rate (smoothness the user sees).
        drawCount++;
        if (now - fpsWindowStart >= 500) {
          fpsVal = Math.round((drawCount * 1000) / (now - fpsWindowStart));
          drawCount = 0;
          fpsWindowStart = now;
          setFps(fpsVal);
        }
        const ctx = ov.getContext('2d');
        if (!ctx) return;
        const o = optsRef.current;
        const res = drawArOverlay(ctx, w, hgt, faceResRef.current, handResRef.current, {
          skull: o.showSkull,
          hands: o.showHands,
          hud: o.showHud,
          theme: o.themeId,
          mirror: o.mirror,
          intensity: o.intensity,
          time: now / 1000,
          fps: fpsVal,
          recording: recordingRef.current,
        });
        if (now - lastStatsAt > 450) {
          lastStatsAt = now;
          setCounts((prev) =>
            prev.faces === res.faces && prev.hands === res.hands
              ? prev
              : { faces: res.faces, hands: res.hands }
          );
        }

        // While recording, composite the mirrored camera frame + overlay into the output canvas.
        if (recordingRef.current) {
          const out = outputRef.current;
          if (out) {
            const octx = out.getContext('2d');
            if (octx) {
              octx.save();
              octx.clearRect(0, 0, out.width, out.height);
              if (o.mirror) {
                octx.translate(out.width, 0);
                octx.scale(-1, 1);
              }
              octx.drawImage(v, 0, 0, out.width, out.height);
              octx.restore();
              octx.drawImage(ov, 0, 0, out.width, out.height);
            }
          }
        }
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      startingRef.current = false;
      runningRef.current = false;
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      streamRef.current = null;
      setPhase('ready');
      const e = err as { name?: string; message?: string };
      const msg =
        e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
          ? 'Camera permission deny ho gayi. Android Settings → Apps → ARUU AI → Permissions me Camera allow karke phir try karo.'
          : e?.name === 'NotFoundError'
            ? 'Is device par camera nahi mila.'
            : e?.message || 'Camera start nahi ho paya.';
      setError(msg);
      setStatus('Camera start nahi hua — photo upload karke bhi effect laga sakte ho.');
    }
  }, []);

  // -------------------------------------------------------------------------
  // Photo capture / video record / photo upload (fallback + still image AR)
  // -------------------------------------------------------------------------
  const capturePhoto = useCallback(() => {
    if (recordingRef.current) return;
    if (phase === 'image') {
      const out = outputRef.current;
      if (!out) return;
      out.toBlob((blob) => {
        if (blob) triggerDownload(blob, `aruu-xray-${themeId}-photo.png`);
      }, 'image/png');
      return;
    }
    if (phase !== 'running') return;
    const video = videoRef.current;
    const overlay = overlayRef.current;
    if (!video || !overlay) return;
    const tmp = document.createElement('canvas');
    tmp.width = overlay.width;
    tmp.height = overlay.height;
    const ctx = tmp.getContext('2d');
    if (!ctx) return;
    ctx.save();
    if (mirror) {
      ctx.translate(tmp.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, tmp.width, tmp.height);
    ctx.restore();
    ctx.drawImage(overlay, 0, 0);
    tmp.toBlob((blob) => {
      if (blob) triggerDownload(blob, `aruu-xray-${themeId}-${Date.now()}.png`);
    }, 'image/png');
  }, [mirror, phase, themeId]);

  const startRecording = useCallback(() => {
    if (phase !== 'running' || recordingRef.current) return;
    const out = outputRef.current;
    if (!out || typeof MediaRecorder === 'undefined' || typeof out.captureStream !== 'function') {
      setError('Video recording is WebView me supported nahi hai. Photo capture use karo.');
      return;
    }
    try {
      const stream = out.captureStream(30);
      recStreamRef.current = stream;
      const mime = pickRecorderMime();
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const chunks = chunksRef.current;
        chunksRef.current = [];
        recordingRef.current = false;
        recStreamRef.current?.getTracks().forEach((t) => t.stop());
        recStreamRef.current = null;
        setRecording(false);
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: mime || 'video/webm' });
          triggerDownload(blob, `aruu-xray-${themeId}-${Date.now()}.webm`);
        }
      };
      recorderRef.current = rec;
      recordingRef.current = true;
      setRecording(true);
      setError(null);
      rec.start(250);
    } catch (err) {
      recordingRef.current = false;
      setRecording(false);
      setError(err instanceof Error ? err.message : 'Recording start nahi hui.');
    }
  }, [phase, themeId]);

  const stopRecording = useCallback(() => {
    stopRecordingInternal(true);
  }, [stopRecordingInternal]);

  const baseImageRef = useRef<HTMLImageElement | null>(null);

  const renderImageOverlay = useCallback(() => {
    const base = baseImageRef.current;
    const overlay = overlayRef.current;
    const output = outputRef.current;
    if (!base || !overlay || !output) return;
    const octx = output.getContext('2d');
    const ov = overlay.getContext('2d');
    if (!octx || !ov) return;
    const o = optsRef.current;
    octx.save();
    octx.clearRect(0, 0, output.width, output.height);
    if (o.mirror) {
      octx.translate(output.width, 0);
      octx.scale(-1, 1);
    }
    octx.drawImage(base, 0, 0, output.width, output.height);
    octx.restore();
    const res = drawArOverlay(ov, overlay.width, overlay.height, faceResRef.current, handResRef.current, {
      skull: o.showSkull,
      hands: o.showHands,
      hud: o.showHud,
      theme: o.themeId,
      mirror: o.mirror,
      intensity: o.intensity,
      time: performance.now() / 1000,
      labelSuffix: 'PHOTO MODE',
    });
    octx.drawImage(overlay, 0, 0);
    setCounts({ faces: res.faces, hands: res.hands });
    setHasResult(res.faces + res.hands > 0);
  }, []);

  // Re-render image-mode output when visual settings change.
  useEffect(() => {
    if (phase !== 'image') return;
    renderImageOverlay();
  }, [phase, showSkull, showHands, showHud, themeId, mirror, intensity, renderImageOverlay]);

  const processImageFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) return;
      const face = faceRef.current;
      const hand = handRef.current;
      if (!face || !hand) {
        setError('AI models abhi load ho rahe hain — thoda wait karke phir photo try karo.');
        return;
      }
      if (runningRef.current) stopCamera();
      setError(null);
      // Uploaded photos should not be flipped by default (selfie-camera mirror is only for live camera).
      setMirror(false);
      setPhase('starting');
      setStatus('Photo par skull + x-ray effect laga raha hoon...');
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Image load nahi hui'));
          img.src = url;
        });
        baseImageRef.current = img;
        const scale = Math.min(1, 960 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(2, Math.round((img.naturalWidth || 640) * scale));
        const h = Math.max(2, Math.round((img.naturalHeight || 480) * scale));
        const overlay = overlayRef.current;
        const output = outputRef.current;
        if (!overlay || !output) throw new Error('Canvas missing');
        overlay.width = w;
        overlay.height = h;
        output.width = w;
        output.height = h;
        setAspect(w / h);
        setPreviewMode('image');

        await face.setOptions({ runningMode: 'IMAGE' });
        await hand.setOptions({ runningMode: 'IMAGE' });
        const fr = face.detect(img) as MpFaceResult;
        const hr = hand.detect(img) as MpHandResult;
        faceResRef.current = { faceLandmarks: fr?.faceLandmarks || [] };
        handResRef.current = {
          landmarks: hr?.landmarks || [],
          handedness: hr?.handedness,
          handednesses: hr?.handednesses,
        };
        renderImageOverlay();
        const faceCount = fr?.faceLandmarks?.length || 0;
        const handCount = hr?.landmarks?.length || 0;
        setPhase('image');
        setStatus(
          faceCount + handCount > 0
            ? `Photo ready: ${faceCount} face, ${handCount} hand detect hue. Capture Photo dabao.`
            : 'Photo me face/hand detect nahi hua — clear photo try karo ya Skull/Hands check karo.'
        );
      } catch (err) {
        baseImageRef.current = null;
        setPhase('ready');
        setPreviewMode('camera');
        setError(err instanceof Error ? err.message : 'Photo process nahi hui.');
        setStatus('Photo process fail ho gayi.');
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    [renderImageOverlay, stopCamera]
  );

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processImageFile(file);
  };

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={onFileChange}
        className="hidden"
      />
      <div className="rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-600/10 via-transparent to-fuchsia-500/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold inline-flex items-center gap-2">
              <ScanLine className="w-5 h-5 text-violet-400" />
              AR Skull &amp; X-Ray Hand Camera
            </h2>
            <p className="text-xs text-slate-500">
              Neon skull mask + glowing x-ray skeleton hands + sci-fi HUD — MediaPipe face &amp; hand
              landmarks, sab kuch offline phone par.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={phase === 'loading'}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <ImagePlus className="w-4 h-4" /> Photo par Effect
            </button>
            {phase === 'running' ? (
              <button
                type="button"
                onClick={stopCamera}
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-red-500/40 bg-red-500/10 text-red-500 inline-flex items-center gap-1.5"
              >
                <CameraOff className="w-4 h-4" /> Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                disabled={phase === 'loading' || phase === 'starting' || phase === 'error'}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                style={{ backgroundColor: theme.primaryColor }}
              >
                {phase === 'starting' || phase === 'loading' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                {phase === 'starting' ? 'Starting...' : 'Start Camera'}
              </button>
            )}
          </div>
        </div>

        {(error || phase === 'error') && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <div className="break-words">{error || 'Kuch galat ho gaya.'}</div>
              {phase === 'error' && (
                <button
                  type="button"
                  onClick={() => setReloadKey((k) => k + 1)}
                  className="px-2 py-1 rounded-lg border border-amber-500/40 font-semibold"
                >
                  Models dobara load karo
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-center">
          <div
            className="relative rounded-2xl overflow-hidden bg-black border border-violet-500/25"
            style={{
              width: `min(100%, calc(58vh * ${aspect}))`,
              aspectRatio: String(aspect),
              minHeight: previewMode === 'camera' && phase !== 'running' && phase !== 'starting' ? 240 : undefined,
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight);
              }}
              className="absolute inset-0 w-full h-full object-contain"
              style={{
                transform: mirror ? 'scaleX(-1)' : 'none',
                display: previewMode === 'camera' && (phase === 'running' || phase === 'starting') ? 'block' : 'none',
              }}
            />
            <canvas
              ref={overlayRef}
              className="absolute inset-0 w-full h-full pointer-events-none"
              style={{ display: previewMode === 'camera' && phase === 'running' ? 'block' : 'none' }}
            />
            <canvas
              ref={outputRef}
              className="absolute inset-0 w-full h-full"
              style={{ display: previewMode === 'image' && phase === 'image' ? 'block' : 'none' }}
            />

            {phase === 'loading' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#07060f]">
                <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
                <div className="text-sm font-semibold text-white">AI vision models loading...</div>
                <div className="text-[11px] text-white/55 max-w-xs">{status}</div>
                <div className="text-[10px] text-white/35">Pehli baar ~2-5 sec lag sakte hain (offline files)</div>
              </div>
            )}

            {(phase === 'starting' || phase === 'image') && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center bg-black/70 backdrop-blur-sm">
                <Loader2 className="w-7 h-7 text-violet-300 animate-spin" />
                <div className="text-xs text-white/80">{status}</div>
              </div>
            )}

            {phase === 'ready' && previewMode !== 'image' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-gradient-to-b from-[#0b0716] to-black">
                <div className="w-14 h-14 rounded-2xl border border-violet-500/40 bg-violet-500/10 flex items-center justify-center">
                  <ScanLine className="w-7 h-7 text-violet-300" />
                </div>
                <div className="text-sm font-semibold text-white">Camera OFF</div>
                <div className="text-[11px] text-white/55 max-w-xs">
                  Start Camera dabao → permission allow karo → chehre par neon skull aur haath par
                  x-ray skeleton dikhega. Ya upar se photo upload karke effect lagao.
                </div>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  <Camera className="w-4 h-4" /> Start Camera
                </button>
              </div>
            )}

            {phase === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center bg-[#0b0510]">
                <div className="text-sm font-semibold text-amber-300">AR Camera abhi start nahi ho sakta</div>
                <div className="text-[11px] text-white/55 max-w-xs">
                  Photo par Effect button se still photo par skull/x-ray try karo.
                </div>
              </div>
            )}

            {recording && (
              <div className="absolute top-3 right-3 px-2 py-1 rounded-lg bg-red-600/90 text-white text-[10px] font-mono font-bold inline-flex items-center gap-1.5 animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-white" /> REC
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="inline-flex items-center gap-2 min-w-0">
            {phase === 'running' ? (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            ) : phase === 'image' ? (
              <Eye className="w-3.5 h-3.5 text-violet-400 shrink-0" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
            )}
            <span className="truncate">{status}</span>
          </div>
          <div className="font-mono text-[10px] flex flex-wrap gap-2">
            {phase === 'running' && <span>FPS {fps}</span>}
            {(phase === 'running' || phase === 'image') && (
              <span>
                FACE {counts.faces} · HAND {counts.hands}
              </span>
            )}
            {phase === 'image' && <span className="text-violet-400">PHOTO MODE</span>}
            {hasResult && <span className="text-emerald-500">TRACKING ACTIVE</span>}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-3.5 space-y-3">
            <div className="text-xs font-bold">Effects</div>
            <div className="flex flex-wrap gap-2 text-xs">
              <label className={`px-2.5 py-1.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${showSkull ? 'border-violet-500 bg-violet-500/10' : 'border-slate-200 dark:border-white/10'}`}>
                <input type="checkbox" checked={showSkull} onChange={(e) => setShowSkull(e.target.checked)} className="accent-violet-500" />
                <Eye className="w-3.5 h-3.5" /> Skull Mask
              </label>
              <label className={`px-2.5 py-1.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${showHands ? 'border-violet-500 bg-violet-500/10' : 'border-slate-200 dark:border-white/10'}`}>
                <input type="checkbox" checked={showHands} onChange={(e) => setShowHands(e.target.checked)} className="accent-violet-500" />
                <Hand className="w-3.5 h-3.5" /> X-Ray Hands
              </label>
              <label className={`px-2.5 py-1.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${showHud ? 'border-violet-500 bg-violet-500/10' : 'border-slate-200 dark:border-white/10'}`}>
                <input type="checkbox" checked={showHud} onChange={(e) => setShowHud(e.target.checked)} className="accent-violet-500" />
                <ScanLine className="w-3.5 h-3.5" /> HUD
              </label>
              <label className={`px-2.5 py-1.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${mirror ? 'border-violet-500 bg-violet-500/10' : 'border-slate-200 dark:border-white/10'}`}>
                <input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} className="accent-violet-500" />
                <Wand2 className="w-3.5 h-3.5" /> Mirror
              </label>
            </div>

            <div className="text-xs font-bold pt-1">Glow Color</div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(AR_THEMES) as ArThemeId[]).map((id) => {
                const t = AR_THEMES[id];
                const active = themeId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setThemeId(id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border inline-flex items-center gap-1.5 ${
                      active ? 'border-violet-500 bg-violet-500/15' : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full border border-white/30" style={{ background: t.swatch }} />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <label className="block text-xs space-y-1">
              <span className="flex justify-between text-slate-500">
                <span>Glow Intensity</span>
                <span className="font-mono tabular-nums">{intensity.toFixed(1)}x</span>
              </span>
              <input
                type="range"
                min={0.4}
                max={1.6}
                step={0.1}
                value={intensity}
                onChange={(e) => setIntensity(Number(e.target.value))}
                className="w-full accent-violet-500"
              />
            </label>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-3.5 space-y-3">
            <div className="text-xs font-bold">Capture &amp; Record</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={capturePhoto}
                disabled={!(phase === 'running' || phase === 'image') || recording}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40"
                style={{ backgroundColor: theme.primaryColor }}
              >
                <Download className="w-3.5 h-3.5" /> Capture Photo
              </button>
              {recording ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-red-500/50 bg-red-500/10 text-red-500 inline-flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" /> Stop &amp; Save Video
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  disabled={phase !== 'running'}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-red-500/40 text-red-500 inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Video className="w-3.5 h-3.5" /> Record Video
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Photo PNG me download hogi (skull + hands + HUD ke saath). Video WebM me record hoti
              hai — recording ke dauran camera hilao aur haath dikhao. Photo mode me sirf photo
              download hoti hai.
            </p>
            <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-2.5 text-[11px] text-slate-500 leading-relaxed">
              <span className="font-semibold text-violet-500">Tip:</span> Achi lighting me chehra
              camera ke saamne rakho, haath open palm dikhao (MediaPipe 21 landmarks). Front camera
              default hai; permission pehli baar maangi jayegi.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
