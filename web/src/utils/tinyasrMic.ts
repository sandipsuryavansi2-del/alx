// Microphone capture and audio decoding helpers for the TinyASR studio.
// Browser-only (call from event handlers / effects, never at module top level).

export interface MicHandle {
  stream: MediaStream;
  ctx: AudioContext;
  node: AudioWorkletNode;
  moduleUrl: string;
}

/**
 * Worklet processor: averages 3 taps (anti-alias) and linearly interpolates
 * from the device rate down to 16 kHz, posting 40 ms Float32Array chunks
 * (640 samples at 16 kHz). Same logic as the official tinyasr web demo.
 */
export const TINYASR_MIC_PROCESSOR = `class AruuPcm16k extends AudioWorkletProcessor {
  constructor() {
    super();
    this.r = sampleRate / 16000;
    this.t = 0;
    this.p = 0;
    this.q = 0;
    this.o = [];
  }
  process(i) {
    const c = i[0][0];
    if (!c) return true;
    const r = this.r, n = c.length, x = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 ? c[j - 1] : this.p, b = c[j], d = j + 1 < n ? c[j + 1] : c[j];
      x[j] = r >= 2 ? (a + b + d) / 3 : b;
    }
    let t = this.t;
    while (t < n - 1) {
      const k = Math.floor(t), f = t - k, a = k < 0 ? this.q : x[k];
      this.o.push(a + (x[k + 1] - a) * f);
      t += r;
    }
    this.t = t - n;
    this.p = c[n - 1];
    this.q = x[n - 1];
    if (this.o.length >= 640) {
      const o = Float32Array.from(this.o);
      this.o = [];
      this.port.postMessage(o, [o.buffer]);
    }
    return true;
  }
}
registerProcessor("aruu-pcm16k", AruuPcm16k);
`;

/**
 * Opens the microphone at the device's own rate and resamples to 16 kHz mono
 * in an AudioWorklet. raw=true disables echo cancellation / noise suppression
 * / gain control (TinyASR was trained on raw audio); the studio falls back to
 * processed audio when a device delivers silence with raw settings.
 */
export async function openMic(raw: boolean, onChunk: (x: Float32Array) => void): Promise<MicHandle> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Is WebView me microphone API (getUserMedia) available nahi hai.');
  }
  if (typeof AudioContext === 'undefined') {
    throw new Error('Is device par Web Audio (AudioContext) support nahi hai.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: raw ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : true,
    video: false,
  });
  let ctx: AudioContext | null = null;
  let moduleUrl = '';
  try {
    ctx = new AudioContext();
    if (!ctx.audioWorklet) throw new Error('AudioWorklet support nahi hai.');
    moduleUrl = URL.createObjectURL(new Blob([TINYASR_MIC_PROCESSOR], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(moduleUrl);
    const src = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, 'aruu-pcm16k');
    node.port.onmessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (data instanceof Float32Array && data.length) onChunk(data);
    };
    src.connect(node);
    if (ctx.state === 'suspended') await ctx.resume();
    return { stream, ctx, node, moduleUrl };
  } catch (err) {
    try {
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    try {
      if (ctx) await ctx.close();
    } catch {
      /* ignore */
    }
    if (moduleUrl) {
      try {
        URL.revokeObjectURL(moduleUrl);
      } catch {
        /* ignore */
      }
    }
    throw err;
  }
}

export function closeMic(m: MicHandle | null | undefined): void {
  if (!m) return;
  try {
    m.node.port.onmessage = null;
    m.node.disconnect();
  } catch {
    /* ignore */
  }
  try {
    m.stream.getTracks().forEach((t) => t.stop());
  } catch {
    /* ignore */
  }
  try {
    void m.ctx.close();
  } catch {
    /* ignore */
  }
  if (m.moduleUrl) {
    try {
      URL.revokeObjectURL(m.moduleUrl);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Decodes any audio/video file the WebView can decode and resamples it to
 * 16 kHz mono Float32 (what TinyASR consumes).
 */
export async function decodeAudioFileTo16k(file: File): Promise<Float32Array> {
  if (typeof AudioContext === 'undefined' || typeof OfflineAudioContext === 'undefined') {
    throw new Error('Is device par audio decoding (Web Audio) support nahi hai.');
  }
  const raw = await file.arrayBuffer();
  const tmp = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await tmp.decodeAudioData(raw);
  } catch {
    throw new Error('Yeh file audio/video format me decode nahi ho payi. WAV/MP3/M4A/OGG/MP4 try karo.');
  } finally {
    try {
      void tmp.close();
    } catch {
      /* ignore */
    }
  }
  if (!decoded || !decoded.duration || !isFinite(decoded.duration)) {
    throw new Error('Audio file khaali ya corrupt lag rahi hai.');
  }
  const frames = Math.max(1, Math.ceil(decoded.duration * 16000));
  const off = new OfflineAudioContext(1, frames, 16000);
  const s = off.createBufferSource();
  s.buffer = decoded;
  s.connect(off.destination);
  s.start();
  const rendered = await off.startRendering();
  return rendered.getChannelData(0).slice();
}

/** Formats seconds as m:ss (or h:mm:ss). */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const p2 = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p2(m)}:${p2(r)}` : `${m}:${p2(r)}`;
}
