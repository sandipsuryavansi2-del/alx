// On-device speech recognition engine: official tinyasr WebAssembly build
// (https://github.com/dkaraush/tinyasr, Apache-2.0), wired for the ARUU AI web app.
//
// The recognizer and tinylid (spoken language ID) run inside Web Workers built
// from the scripts below (single-threaded build so no COOP/COEP headers or
// SharedArrayBuffer are needed inside the Android WebView). Model files are
// downloaded on demand from HuggingFace with a GitHub raw mirror fallback and
// cached in Cache Storage for offline reuse.
import {
  TINYASR_HELPER_FILES,
  TINYASR_MODELS,
  tinyAsrAssetUrls,
  tinyAsrCacheKey,
  TINYASR_CACHE_NAME,
  type TinyAsrEvent,
  type TinyAsrLidResult,
} from './tinyasr';

export interface TinyAsrRecognizerPayload {
  job: number;
  reset?: boolean;
  ev: TinyAsrEvent[];
}

export interface TinyAsrModelProgress {
  file: string;
  phase: 'download' | 'unzip' | 'load';
  loaded?: number;
  total?: number | null;
  fromCache?: boolean;
}

export interface TinyAsrEngineHandlers {
  onRecognizerEvent?: (p: TinyAsrRecognizerPayload) => void;
  onFileProgress?: (job: number, done: number, lang: string) => void;
  onFileDone?: (job: number, rtf: number, lang: string) => void;
  onSessionStopped?: (job: number) => void;
  onWorkerError?: (message: string) => void;
  onModelProgress?: (p: TinyAsrModelProgress) => void;
  onLidReady?: (langs: string[]) => void;
  onLidError?: (message: string) => void;
}

// --- Embedded worker sources -------------------------------------------------
// Kept as plain strings so the workers can be created from blob URLs without
// depending on bundler worker output paths (works in Vite and Android WebView).

export const TINYASR_WORKER_SCRIPT = `
// tinyasr recognition worker (single-thread WebAssembly build).
// Adapted from https://github.com/dkaraush/tinyasr web/index.html (Apache-2.0).
var x = null;
var MEM = null;
var models = {};
var BEAM = 1;
var S = 0, M = 0, curJob = 0;
var vad = null, para = null;

function mem() { return new Uint8Array(MEM.buffer); }
function str(p) { if (!p) return null; var m = mem(), e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); }
function put(b) { var p = x.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; }
function cstr(s) { return put(new TextEncoder().encode(s + "\\0")); }
function free(a) { x.tinyasr_dealloc(a[0], a[1]); }
function withPcm(a, f) {
  var p = x.tinyasr_alloc(a.length * 4);
  new Float32Array(MEM.buffer, p, a.length).set(a);
  try { return f(p); } finally { x.tinyasr_dealloc(p, a.length * 4); }
}
function instantiate(m) {
  var mod = new WebAssembly.Module(m.wasm);
  var ex = new WebAssembly.Instance(mod, { env: { now: function () { return performance.now() / 1000; } } }).exports;
  MEM = ex.memory;
  return ex;
}
function load(file, buf) {
  if (models[file]) return;
  var a = put(new Uint8Array(buf)), v = put(vad), err = x.tinyasr_alloc(256);
  var m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a); free(v);
  var e = str(err); x.tinyasr_dealloc(err, 256);
  if (!m) throw new Error(e || "could not load " + file);
  if (para) {
    var pb = put(para), pe = x.tinyasr_alloc(256);
    x.tinyasr_set_para(m, pb[0], pb[1], pe, 256);
    free(pb); x.tinyasr_dealloc(pe, 256);
  }
  models[file] = m;
}
function create(make, lang) {
  var l = cstr(lang || ""), err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  var p = make(l[0], err, 512), e = str(err);
  free(l); x.tinyasr_dealloc(err, 512);
  if (!p) throw new Error(e || "could not start recognition");
  return p;
}
function newSession(lang) {
  return create(function (l, err, n) { return x.tinyasr_session_new(M, l, x.tinyasr_clock(), BEAM, 0, err, n); }, lang);
}
function stop() {
  if (!S) return;
  postMessage({ type: "events", job: curJob, ev: JSON.parse(str(x.tinyasr_session_finish(S))) });
  x.tinyasr_session_free(S); S = 0;
}
onmessage = async function (ev) {
  var m = ev.data;
  try {
    if (m.type === "init") {
      vad = new Uint8Array(m.vad);
      para = m.para ? new Uint8Array(m.para) : null;
      x = instantiate(m);
      postMessage({ type: "ready" });
    } else if (m.type === "model") {
      var t = performance.now();
      load(m.file, m.buf);
      postMessage({ type: "loaded", file: m.file, ms: performance.now() - t });
    } else if (m.type === "start") {
      stop();
      curJob = m.job || 0;
      M = models[m.file];
      S = newSession(m.lang);
    } else if (m.type === "replay") {
      if (S) { x.tinyasr_session_free(S); S = 0; }
      curJob = m.job || 0;
      M = models[m.file];
      S = newSession(m.lang);
      var evs = [];
      for (var i = 0; i < m.chunks.length; i++) {
        var c = m.chunks[i];
        evs.push.apply(evs, JSON.parse(str(withPcm(c, function (p) { return x.tinyasr_session_push(S, p, c.length); }))));
      }
      postMessage({ type: "events", job: curJob, reset: true, ev: evs });
      if (m.finish) stop();
    } else if (m.type === "audio") {
      if (S) postMessage({ type: "events", job: curJob, ev: JSON.parse(str(withPcm(m.x, function (p) { return x.tinyasr_session_push(S, p, m.x.length); }))) });
    } else if (m.type === "stop") {
      stop();
      postMessage({ type: "stopped", job: curJob });
    } else if (m.type === "file") {
      stop();
      curJob = m.job || 0;
      var t0 = performance.now();
      var totalSec = m.x.length / 16000;
      var f = create(function (l, err, n) { return x.tinyasr_file_new(models[m.file], l, BEAM, err, n); }, m.lang);
      var drain = function () {
        for (var r; (r = x.tinyasr_file_next(f));) {
          postMessage({ type: "events", job: curJob, ev: [{ type: "commit", words: JSON.parse(str(r)) }] });
          postMessage({ type: "progress", job: curJob, done: totalSec > 0 ? Math.min(1, x.tinyasr_file_position(f) / totalSec) : 1, lang: str(x.tinyasr_file_lang(f)) });
        }
      };
      for (var off = 0; off < m.x.length; off += 80000) {
        var ch = m.x.subarray(off, Math.min(off + 80000, m.x.length));
        withPcm(ch, function (p) { x.tinyasr_file_push(f, p, ch.length); });
        drain();
      }
      x.tinyasr_file_finish(f);
      drain();
      var lang = str(x.tinyasr_file_lang(f));
      x.tinyasr_file_free(f);
      postMessage({ type: "filedone", job: curJob, rtf: (performance.now() - t0) / 1000 / totalSec, lang: lang });
    }
  } catch (err) { postMessage({ type: "error", job: curJob, text: String(err && err.stack || err) }); }
};
`;

export const TINYASR_LID_SCRIPT = `
// tinylid spoken-language-ID worker (single-thread WebAssembly build of tinyasr).
// Adapted from https://github.com/dkaraush/tinyasr web/index.html (Apache-2.0).
var ex = null, MEM = null, h = 0, n = 0;
function mem() { return new Uint8Array(MEM.buffer); }
function str(p) { if (!p) return null; var m = mem(), e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); }
onmessage = async function (ev) {
  var m = ev.data;
  try {
    if (m.type === "init") {
      var mod = new WebAssembly.Module(m.wasm);
      ex = new WebAssembly.Instance(mod, { env: { now: function () { return performance.now() / 1000; } } }).exports;
      MEM = ex.memory;
      var b = new Uint8Array(m.model), p = ex.tinylid_alloc(b.length);
      mem().set(b, p);
      h = ex.tinylid_load(p, b.length); ex.tinylid_dealloc(p, b.length);
      n = ex.tinylid_num_languages(h);
      var langs = [];
      for (var i = 0; i < n; i++) langs.push(str(ex.tinylid_language(h, i)));
      postMessage({ type: "ready", langs: langs });
    } else if (m.type === "predict") {
      var a = ex.tinylid_alloc(m.x.length * 4), o = ex.tinylid_alloc(n * 4);
      new Float32Array(MEM.buffer, a, m.x.length).set(m.x);
      var rc = ex.tinylid_predict(h, a, m.x.length, 16000, 0, o);
      var probs = new Float32Array(MEM.buffer, o, n).slice();
      ex.tinylid_dealloc(a, m.x.length * 4); ex.tinylid_dealloc(o, n * 4);
      postMessage({ type: "probs", id: m.id, probs: rc === 0 ? probs : null });
    }
  } catch (err) { postMessage({ type: "lid_error", text: String(err && err.stack || err) }); }
};
`;

/** Gzip payloads are unpacked with the browser's DecompressionStream; plain payloads pass through. */
export async function gunzipBuffer(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  const DS = (globalThis as unknown as { DecompressionStream?: typeof DecompressionStream }).DecompressionStream;
  if (typeof DS !== 'function') {
    throw new Error('Is WebView me gzip decompression support nahi hai (DecompressionStream missing).');
  }
  const stream = new Blob([buf]).stream().pipeThrough(new DS('gzip'));
  return new Response(stream).arrayBuffer();
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err || 'Unknown error');
}

export class TinyAsrEngine {
  handlers: TinyAsrEngineHandlers = {};

  private recWorker: Worker | null = null;
  private lidWorker: Worker | null = null;
  private workerUrls: string[] = [];

  private bootPromise: Promise<void> | null = null;
  private ready = false;
  private lidReadyPromise: Promise<boolean> | null = null;
  private lidLangs: string[] | null = null;
  private lidSeq = 0;
  private lidWaiters = new Map<number, (probs: Float32Array | null) => void>();

  private loadedModels = new Set<string>();
  private modelPromises = new Map<string, Promise<void>>();
  private pendingReady: { resolve: () => void; reject: (e: Error) => void } | null = null;
  private pendingLidReady: { resolve: () => void; reject: (e: Error) => void } | null = null;
  private pendingLoads = new Map<string, { resolve: () => void; reject: (e: Error) => void }>();

  private disposed = false;

  // --- public state ----------------------------------------------------------

  isReady(): boolean {
    return this.ready && !this.disposed;
  }

  isModelLoaded(file: string): boolean {
    return this.loadedModels.has(file);
  }

  isLidReady(): boolean {
    return this.lidLangs !== null;
  }

  /** Fetches the local WASM runtime + helper models and starts the recognizer worker. */
  boot(): Promise<void> {
    if (!this.bootPromise) {
      this.bootPromise = this.doBoot().catch((err) => {
        this.bootPromise = null;
        throw err;
      });
    }
    return this.bootPromise;
  }

  private async doBoot(): Promise<void> {
    if (this.disposed) throw new Error('Engine disposed');
    const wasm = await this.loadWasm();
    const [vadGz, paraGz] = await Promise.all([
      this.fetchAsset(TINYASR_HELPER_FILES.vad),
      this.fetchAsset(TINYASR_HELPER_FILES.para).catch(() => null),
    ]);
    const vad = await gunzipBuffer(vadGz);
    const para = paraGz ? await gunzipBuffer(paraGz) : null;

    const worker = this.spawnWorker(TINYASR_WORKER_SCRIPT, (m) => this.handleRecMessage(m), (msg) => {
      this.failRecPending(new Error(msg));
      if (!this.ready) return;
      this.handlers.onWorkerError?.(msg);
    });
    this.recWorker = worker;

    await new Promise<void>((resolve, reject) => {
      this.pendingReady = { resolve, reject };
      const transfer: Transferable[] = [wasm, vad];
      if (para) transfer.push(para);
      try {
        worker.postMessage({ type: 'init', wasm, vad, para }, transfer);
      } catch (e) {
        this.pendingReady = null;
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
    this.ready = true;
    // tinylid (auto language detection) loads in the background; the recognizer
    // itself is usable right away with an explicit language.
    this.startLid();
  }

  private startLid(): void {
    if (this.lidReadyPromise) return;
    this.lidReadyPromise = (async () => {
      try {
        const wasm = await this.loadWasm();
        const lidGz = await this.fetchAsset(TINYASR_HELPER_FILES.lid);
        const model = await gunzipBuffer(lidGz);
        if (this.disposed) return false;
        const worker = this.spawnWorker(TINYASR_LID_SCRIPT, (m) => this.handleLidMessage(m), (msg) => {
          this.failLidPending(new Error(msg));
          this.failLidWaiters();
          this.handlers.onLidError?.(msg);
        });
        this.lidWorker = worker;
        await new Promise<void>((resolve, reject) => {
          this.pendingLidReady = { resolve, reject };
          try {
            worker.postMessage({ type: 'init', wasm, model }, [wasm, model]);
          } catch (e) {
            this.pendingLidReady = null;
            reject(e instanceof Error ? e : new Error(String(e)));
          }
        });
        return true;
      } catch (err) {
        this.pendingLidReady = null;
        if (!this.disposed) this.handlers.onLidError?.(errorMessage(err));
        return false;
      }
    })();
  }

  private spawnWorker(
    script: string,
    onMessage: (data: Record<string, unknown>) => void,
    onError: (message: string) => void
  ): Worker {
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    this.workerUrls.push(url);
    const worker = new Worker(url);
    worker.onmessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (data && typeof data === 'object') onMessage(data as Record<string, unknown>);
    };
    worker.onerror = (ev: ErrorEvent) => {
      onError(ev.message || 'Speech worker failed to start');
    };
    worker.onmessageerror = () => onError('Speech worker message error');
    return worker;
  }

  // --- recognizer messages ---------------------------------------------------

  private handleRecMessage(m: Record<string, unknown>): void {
    const type = String(m.type || '');
    if (type === 'ready') {
      const p = this.pendingReady;
      this.pendingReady = null;
      p?.resolve();
    } else if (type === 'loaded') {
      const file = String(m.file || '');
      const p = this.pendingLoads.get(file);
      this.pendingLoads.delete(file);
      p?.resolve();
    } else if (type === 'events') {
      this.handlers.onRecognizerEvent?.({
        job: Number(m.job) || 0,
        reset: !!m.reset,
        ev: Array.isArray(m.ev) ? (m.ev as TinyAsrEvent[]) : [],
      });
    } else if (type === 'progress') {
      this.handlers.onFileProgress?.(Number(m.job) || 0, Number(m.done) || 0, String(m.lang || ''));
    } else if (type === 'filedone') {
      this.handlers.onFileDone?.(Number(m.job) || 0, Number(m.rtf) || 0, String(m.lang || ''));
    } else if (type === 'stopped') {
      this.handlers.onSessionStopped?.(Number(m.job) || 0);
    } else if (type === 'error') {
      const err = new Error(String(m.text || 'tinyasr worker error'));
      const hadPending = !!this.pendingReady || this.pendingLoads.size > 0;
      this.failRecPending(err);
      if (!hadPending && this.ready) this.handlers.onWorkerError?.(err.message);
    }
  }

  private failRecPending(err: Error): void {
    const p = this.pendingReady;
    this.pendingReady = null;
    p?.reject(err);
    const loads = Array.from(this.pendingLoads.values());
    this.pendingLoads.clear();
    for (const l of loads) l.reject(err);
  }

  private handleLidMessage(m: Record<string, unknown>): void {
    const type = String(m.type || '');
    if (type === 'ready') {
      const langs = Array.isArray(m.langs) ? (m.langs as string[]) : [];
      this.lidLangs = langs;
      const p = this.pendingLidReady;
      this.pendingLidReady = null;
      p?.resolve();
      this.handlers.onLidReady?.(langs);
    } else if (type === 'probs') {
      const id = Number(m.id) || 0;
      const waiter = this.lidWaiters.get(id);
      this.lidWaiters.delete(id);
      const probs = m.probs ? (m.probs as Float32Array) : null;
      waiter?.(probs);
    } else if (type === 'lid_error') {
      const err = new Error(String(m.text || 'tinylid worker error'));
      this.failLidPending(err);
      this.failLidWaiters();
      this.handlers.onLidError?.(err.message);
    }
  }

  private failLidPending(err: Error): void {
    const p = this.pendingLidReady;
    this.pendingLidReady = null;
    p?.reject(err);
  }

  private failLidWaiters(): void {
    const waiters = Array.from(this.lidWaiters.values());
    this.lidWaiters.clear();
    for (const w of waiters) w(null);
  }

  // --- model files -----------------------------------------------------------

  private async openCache(): Promise<Cache | null> {
    try {
      if (typeof caches === 'undefined') return null;
      return await caches.open(TINYASR_CACHE_NAME);
    } catch {
      return null;
    }
  }

  private async cacheMatch(file: string): Promise<ArrayBuffer | null> {
    try {
      const cache = await this.openCache();
      if (!cache) return null;
      const res = await cache.match(tinyAsrCacheKey(file));
      if (!res) return null;
      return await res.arrayBuffer();
    } catch {
      return null;
    }
  }

  private async cachePut(file: string, buf: ArrayBuffer): Promise<void> {
    try {
      const cache = await this.openCache();
      if (!cache) return;
      await cache.put(
        tinyAsrCacheKey(file),
        new Response(buf, { headers: { 'Content-Type': 'application/gzip' } })
      );
    } catch {
      /* storage is best-effort; the download still works without a cache */
    }
  }

  /** Removes all cached model downloads; returns how many entries were removed. */
  async clearModelCache(): Promise<number> {
    try {
      const cache = await this.openCache();
      if (!cache) return 0;
      const keys = await cache.keys();
      let n = 0;
      for (const k of keys) {
        if (await cache.delete(k)) n++;
      }
      return n;
    } catch {
      return 0;
    }
  }

  private async loadWasm(): Promise<ArrayBuffer> {
    const get = async (path: string): Promise<ArrayBuffer> => {
      const res = await fetch(path);
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
      return await res.arrayBuffer();
    };
    try {
      const relaxed = await get('/tinyasr/tinyasr-relaxed.wasm');
      if (WebAssembly.validate(relaxed)) return relaxed;
    } catch {
      /* fall through to the portable build */
    }
    return get('/tinyasr/tinyasr.wasm');
  }

  private async fetchAsset(file: string): Promise<ArrayBuffer> {
    const cached = await this.cacheMatch(file);
    if (cached) return cached;
    const urls = tinyAsrAssetUrls(file);
    let lastError: unknown = null;
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        await this.cachePut(file, buf);
        return buf;
      } catch (err) {
        lastError = err;
      }
    }
    throw new Error(
      `Download failed for ${file}.gz (${errorMessage(lastError) || 'network error'}). Internet connection check karo.`
    );
  }

  private async downloadModelGz(file: string, fallbackTotal: number): Promise<ArrayBuffer> {
    const cached = await this.cacheMatch(file);
    if (cached) {
      this.handlers.onModelProgress?.({
        file,
        phase: 'download',
        loaded: cached.byteLength,
        total: cached.byteLength,
        fromCache: true,
      });
      return cached;
    }
    const urls = tinyAsrAssetUrls(file);
    let lastError: unknown = null;
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const headerLen = Number(res.headers.get('content-length') || 0);
        const total = headerLen > 0 ? headerLen : fallbackTotal;
        let buf: ArrayBuffer;
        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader();
          const parts: Uint8Array[] = [];
          let loaded = 0;
          this.handlers.onModelProgress?.({ file, phase: 'download', loaded: 0, total });
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value && value.byteLength) {
              parts.push(value);
              loaded += value.byteLength;
              this.handlers.onModelProgress?.({ file, phase: 'download', loaded, total });
            }
          }
          const merged = new Uint8Array(loaded);
          let off = 0;
          for (const p of parts) {
            merged.set(p, off);
            off += p.byteLength;
          }
          buf = merged.buffer as ArrayBuffer;
        } else {
          buf = await res.arrayBuffer();
          this.handlers.onModelProgress?.({ file, phase: 'download', loaded: buf.byteLength, total: buf.byteLength });
        }
        await this.cachePut(file, buf);
        return buf;
      } catch (err) {
        lastError = err;
      }
    }
    throw new Error(
      `Model download failed (${errorMessage(lastError) || 'network error'}). Internet connection check karo.`
    );
  }

  /**
   * Makes sure the speech model is loaded in the recognizer worker. Resolves
   * once loaded; progress is reported through handlers.onModelProgress.
   */
  ensureModel(index: number): Promise<void> {
    const info = TINYASR_MODELS[index];
    if (!info) return Promise.reject(new Error('Unknown tinyasr model index: ' + index));
    const file = info.file;
    if (this.loadedModels.has(file)) return Promise.resolve();
    const inflight = this.modelPromises.get(file);
    if (inflight) return inflight;
    const p = this.loadModel(index, file).finally(() => {
      this.modelPromises.delete(file);
    });
    this.modelPromises.set(file, p);
    return p;
  }

  private async loadModel(index: number, file: string): Promise<void> {
    if (!this.recWorker) throw new Error('Speech engine abhi ready nahi hai.');
    const info = TINYASR_MODELS[index];
    this.handlers.onModelProgress?.({
      file,
      phase: 'download',
      loaded: 0,
      total: Math.round(info.mb * 1e6),
    });
    const gz = await this.downloadModelGz(file, Math.round(info.mb * 1e6));
    this.handlers.onModelProgress?.({ file, phase: 'unzip' });
    const unpacked = await gunzipBuffer(gz);
    if (this.disposed || !this.recWorker) throw new Error('Speech engine closed.');
    this.handlers.onModelProgress?.({ file, phase: 'load' });
    await new Promise<void>((resolve, reject) => {
      this.pendingLoads.set(file, { resolve, reject });
      try {
        this.recWorker!.postMessage({ type: 'model', file, buf: unpacked }, [unpacked]);
      } catch (e) {
        this.pendingLoads.delete(file);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
    this.loadedModels.add(file);
  }

  // --- recognition sessions --------------------------------------------------

  startSession(file: string, lang: string, job: number): void {
    if (!this.recWorker) throw new Error('Speech engine abhi ready nahi hai.');
    this.recWorker.postMessage({ type: 'start', file, lang, job });
  }

  postAudio(x: Float32Array): void {
    if (!this.recWorker) return;
    this.recWorker.postMessage({ type: 'audio', x }, [x.buffer]);
  }

  stopSession(): void {
    if (!this.recWorker) return;
    this.recWorker.postMessage({ type: 'stop' });
  }

  replay(file: string, lang: string, chunks: Float32Array[], finish: boolean, job: number): void {
    if (!this.recWorker) throw new Error('Speech engine abhi ready nahi hai.');
    const transfer = chunks.map((c) => c.buffer as ArrayBuffer);
    this.recWorker.postMessage({ type: 'replay', file, lang, chunks, finish, job }, transfer);
  }

  transcribe(file: string, lang: string, x: Float32Array, job: number): void {
    if (!this.recWorker) throw new Error('Speech engine abhi ready nahi hai.');
    this.recWorker.postMessage({ type: 'file', file, lang, x, job }, [x.buffer]);
  }

  // --- spoken language ID ----------------------------------------------------

  /**
   * Waits for the background tinylid model to finish loading. Resolves true when
   * spoken-language ID is usable, false when it failed or the engine closed.
   */
  async ensureLid(): Promise<boolean> {
    if (this.lidLangs !== null) return true;
    if (!this.lidReadyPromise) return false;
    try {
      return await this.lidReadyPromise;
    } catch {
      return false;
    }
  }

  /** Runs tinylid on 16 kHz mono audio; resolves null when the model is unavailable. Takes ownership of x. */
  async detect(x: Float32Array): Promise<TinyAsrLidResult | null> {
    const ready = this.lidReadyPromise ? await this.lidReadyPromise : false;
    if (!ready || !this.lidWorker || !this.lidLangs || this.disposed) return null;
    const langs = this.lidLangs;
    const id = ++this.lidSeq;
    return new Promise<TinyAsrLidResult | null>((resolve) => {
      this.lidWaiters.set(id, (probs) => {
        if (!probs || !probs.length) {
          resolve(null);
          return;
        }
        const top = Array.from(probs)
          .map((p, i) => ({ lang: langs[i] || '', p }))
          .sort((a, b) => b.p - a.p)
          .slice(0, 5);
        if (!top.length) {
          resolve(null);
          return;
        }
        resolve({ lang: top[0].lang, p: top[0].p, top });
      });
      try {
        this.lidWorker!.postMessage({ type: 'predict', id, x }, [x.buffer]);
      } catch {
        this.lidWaiters.delete(id);
        resolve(null);
      }
    });
  }

  // --- cleanup ---------------------------------------------------------------

  dispose(): void {
    this.disposed = true;
    this.ready = false;
    try {
      this.recWorker?.terminate();
    } catch {
      /* ignore */
    }
    try {
      this.lidWorker?.terminate();
    } catch {
      /* ignore */
    }
    this.recWorker = null;
    this.lidWorker = null;
    for (const url of this.workerUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }
    this.workerUrls = [];
    this.failRecPending(new Error('Engine disposed'));
    this.failLidPending(new Error('Engine disposed'));
    this.failLidWaiters();
    this.pendingLoads.clear();
    this.loadedModels.clear();
    this.modelPromises.clear();
    this.bootPromise = null;
    this.lidReadyPromise = null;
  }
}
