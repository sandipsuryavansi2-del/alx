import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  AudioWaveform,
  Captions,
  Check,
  CircleAlert,
  Copy,
  Cpu,
  Download,
  FileAudio,
  FileText,
  HardDriveDownload,
  Info,
  Languages,
  LoaderCircle,
  Mic,
  RefreshCw,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { triggerDownload } from '../utils/audioWav';
import {
  TINYASR_LID_AT,
  TINYASR_LID_MOVE,
  TINYASR_MODELS,
  baseLang,
  buildSrt,
  concatChunks,
  formatMB,
  langName,
  likeliestKnownLanguage,
  modelIndexForLanguage,
  paragraphsToText,
  recordingWavFilename,
  srtFilename,
  speechOnly,
  transcriptFilename,
  uploadWavFilename,
  variantForModel,
  wavFromChunks,
  type TinyAsrEvent,
  type TinyAsrLidResult,
  type TinyAsrModelInfo,
  type TinyAsrWord,
} from '../utils/tinyasr';
import {
  TinyAsrEngine,
  type TinyAsrEngineHandlers,
  type TinyAsrModelProgress,
} from '../utils/tinyasrEngine';
import {
  closeMic,
  decodeAudioFileTo16k,
  formatClock,
  openMic,
  type MicHandle,
} from '../utils/tinyasrMic';

// LocalStorage keys (all SSR-safe through readPref/writePref).
const LS_MODEL = 'aruu_tinyasr_model_v1';
const LS_LANG = 'aruu_tinyasr_lang_v1';
const LS_LAST_LANG = 'aruu_tinyasr_lastlang_v1';
const LS_VARIANT_PREFIX = 'aruu_tinyasr_variant_';

type ModelChoice = 'auto' | number;
type EnginePhase = 'idle' | 'booting' | 'ready' | 'error';
type BusyAction = 'boot' | 'model' | 'mic' | 'decode' | 'file' | null;

interface Transcript {
  paras: TinyAsrWord[][];
  open: TinyAsrWord[];
  tail: TinyAsrWord[];
}

type ExportInfo =
  | { kind: 'record'; durationSec: number; chunks: Float32Array[] }
  | {
      kind: 'file';
      originalName: string;
      originalFile: File;
      fileAudio: Float32Array;
      durationSec: number;
    };

interface RecState {
  job: number;
  chunks: Float32Array[];
  auto: boolean;
  lang: string;
  file: string;
  step: number;
  busy: boolean;
  done: boolean;
  confirmed: boolean;
  cleared: boolean;
  paraIndex: number;
  mic: MicHandle | null;
  raw: boolean;
  peak: number;
  heard: number;
}

type Verdict = TinyAsrLidResult & { sure: boolean };

const EMPTY_TRANSCRIPT: Transcript = { paras: [[]], open: [], tail: [] };

function readPref(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: preferences simply are not persisted */
  }
}

function uiPrefLang(): string {
  try {
    const l = (typeof navigator !== 'undefined' && navigator.language) || 'en';
    return l.slice(0, 2).toLowerCase();
  } catch {
    return 'en';
  }
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err || 'Unknown error');
}

function shortError(msg: string, max = 420): string {
  const clean = msg.replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max) + '…' : clean;
}

function pct(p: number): string {
  return Math.round(p * 100) + '%';
}

function readInitialModelChoice(): ModelChoice {
  const raw = readPref(LS_MODEL);
  if (!raw || raw === 'auto') return 'auto';
  const n = Number(raw);
  if (Number.isInteger(n) && n >= 0 && n < TINYASR_MODELS.length) return n;
  return 'auto';
}

function manualModelFor(choice: ModelChoice): TinyAsrModelInfo | null {
  return typeof choice === 'number' ? TINYASR_MODELS[choice] || null : null;
}

function readSavedLastLang(): string | null {
  const l = readPref(LS_LAST_LANG);
  if (l && modelIndexForLanguage(l) !== null) return l;
  return null;
}

function initialAutoLang(): string {
  return readSavedLastLang() || (modelIndexForLanguage(uiPrefLang()) !== null ? uiPrefLang() : 'en');
}

function readVariant(lang: string): string | null {
  return readPref(LS_VARIANT_PREFIX + lang);
}

/** Default language inside a manually chosen model (mirrors the official demo's fillLangs). */
function initialLangForModel(M: TinyAsrModelInfo): string {
  const keep = readPref(LS_LANG);
  if (keep && M.langs.includes(keep)) return keep;
  const ui = uiPrefLang();
  if (M.langs.some((l) => baseLang(l) === ui)) return variantForModel(M, ui, readVariant(ui));
  const saved = readSavedLastLang();
  if (saved) {
    const b = baseLang(saved);
    if (M.langs.some((l) => baseLang(l) === b)) return variantForModel(M, b, readVariant(b));
  }
  return M.langs[0];
}

function readInitialSelectedLang(): string {
  const M = manualModelFor(readInitialModelChoice());
  return M ? initialLangForModel(M) : initialAutoLang();
}

function applyEvents(t: Transcript, evs: TinyAsrEvent[], reset: boolean): Transcript {
  if (!reset && !evs.length) return t;
  const paras = t.paras.map((p) => p.slice());
  if (!paras.length) paras.push([]);
  if (reset) paras[paras.length - 1] = [];
  let open = reset ? [] : t.open;
  let tail = reset ? [] : t.tail;
  for (const e of evs) {
    if (!e || !e.type) continue;
    if (e.type === 'commit') {
      const words = Array.isArray(e.words) ? e.words : [];
      paras[paras.length - 1] = paras[paras.length - 1].concat(words);
      open = [];
      tail = [];
    } else if (e.type === 'replace') {
      paras[paras.length - 1] = Array.isArray(e.words) ? e.words.slice() : [];
      open = [];
      tail = [];
    } else if (e.type === 'partial') {
      open = Array.isArray(e.open) ? e.open : [];
      tail = Array.isArray(e.tail) ? e.tail : [];
    }
  }
  return { paras, open, tail };
}

function mergePartial(t: Transcript): Transcript {
  if (!t.open.length && !t.tail.length) return t;
  const paras = t.paras.map((p) => p.slice());
  if (!paras.length) paras.push([]);
  paras[paras.length - 1] = paras[paras.length - 1].concat(t.open, t.tail);
  return { paras, open: [], tail: [] };
}

function transcriptToParas(t: Transcript): TinyAsrWord[][] {
  return mergePartial(t).paras;
}

function isNewlineText(s: string): boolean {
  return s === '\n' || s === '\n\n';
}

function formatLidInfo(r: TinyAsrLidResult, sec: number, minP: number): string {
  const base = `tinylid · ${sec.toFixed(1)}s speech: ${r.top
    .map((t) => `${t.lang} ${pct(t.p)}`)
    .join(' · ')}`;
  return r.p >= minP && r.lang !== 'other' ? base : `${base} (not sure, needs ${pct(minP)})`;
}

/** Renders recognized words with the same spacing/join rules as the official tinyasr demo. */
const WordList: React.FC<{
  words: TinyAsrWord[];
  paraIndex?: number;
  activeIndex?: number | null;
  clickable?: boolean;
  onWordClick?: (paraIndex: number, wordIndex: number, word: TinyAsrWord) => void;
}> = ({ words, paraIndex, activeIndex, clickable, onWordClick }) => {
  const out: React.ReactNode[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w || typeof w.text !== 'string') continue;
    if (w.text === '\n') {
      out.push(<br key={i} />);
      continue;
    }
    if (w.text === '\n\n') {
      out.push(
        <React.Fragment key={i}>
          <br />
          <br />
        </React.Fragment>
      );
      continue;
    }
    const prev = i > 0 ? words[i - 1] : null;
    const prefix = prev && !w.join && !isNewlineText(prev.text) ? ' ' : '';
    if (clickable && typeof paraIndex === 'number' && onWordClick) {
      const active = activeIndex === i;
      out.push(
        <React.Fragment key={i}>
          {prefix}
          <button
            type="button"
            onClick={() => onWordClick(paraIndex, i, w)}
            title={`${(Number.isFinite(w.start) ? w.start : 0).toFixed(2)}s se play karo`}
            className={`inline rounded px-0.5 -mx-0.5 transition-colors ${
              active
                ? 'bg-fuchsia-500/30 text-fuchsia-700 dark:text-fuchsia-200'
                : 'hover:bg-fuchsia-500/15 hover:text-fuchsia-700 dark:hover:text-fuchsia-200'
            }`}
          >
            {w.text}
          </button>
        </React.Fragment>
      );
    } else {
      out.push(
        <React.Fragment key={i}>
          {prefix}
          {w.text}
        </React.Fragment>
      );
    }
  }
  return <>{out}</>;
};

export const TinyAsrStudioView: React.FC = () => {
  // ---- selection / preferences --------------------------------------------
  const [modelChoice, setModelChoice] = useState<ModelChoice>(readInitialModelChoice);
  const [selectedLang, setSelectedLang] = useState<string>(readInitialSelectedLang);
  const manualModel = manualModelFor(modelChoice);
  const modelChoiceRef = useRef<ModelChoice>(modelChoice);
  const selectedLangRef = useRef<string>(selectedLang);
  const autoLangRef = useRef<string>(initialAutoLang());
  modelChoiceRef.current = modelChoice;
  selectedLangRef.current = selectedLang;

  // ---- UI state -----------------------------------------------------------
  const [phase, setPhase] = useState<EnginePhase>('idle');
  const phaseRef = useRef<EnginePhase>('idle');
  const [status, setStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [lidInfo, setLidInfo] = useState<string | null>(null);
  const [lidError, setLidError] = useState<string | null>(null);
  const [modelProgress, setModelProgress] = useState<TinyAsrModelProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [recording, setRecording] = useState(false);
  const [stopping, setStopping] = useState(false);
  const stoppingRef = useRef(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const transcribingRef = useRef(false);
  const [fileProgress, setFileProgress] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<Transcript>(EMPTY_TRANSCRIPT);
  const transcriptRef = useRef<Transcript>(transcript);
  transcriptRef.current = transcript;
  const [paraAudio, setParaAudio] = useState<Array<string | null>>([null]);
  const paraAudioRef = useRef<Array<string | null>>([null]);
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [activeWord, setActiveWord] = useState<{ pi: number; i: number } | null>(null);
  const [exportInfo, setExportInfo] = useState<ExportInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [cacheMsg, setCacheMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // ---- refs for engine / recording ----------------------------------------
  const engineRef = useRef<TinyAsrEngine | null>(null);
  const bootPromiseRef = useRef<Promise<TinyAsrEngine> | null>(null);
  const disposedRef = useRef(false);
  const handlersRef = useRef<TinyAsrEngineHandlers>({});
  const recRef = useRef<RecState | null>(null);
  const activeJobRef = useRef<number>(-1);
  const jobSeqRef = useRef<number>(0);
  const modeRef = useRef<'idle' | 'record' | 'file'>('idle');
  const trackedUrlsRef = useRef<Set<string>>(new Set());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioParaRef = useRef<number>(0);
  const pendingSeekRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ---- small shared helpers -----------------------------------------------
  function setPhaseBoth(p: EnginePhase) {
    phaseRef.current = p;
    setPhase(p);
  }

  function setBusyBoth(v: boolean) {
    busyRef.current = v;
    setBusy(v);
  }

  function setTranscribingBoth(v: boolean) {
    transcribingRef.current = v;
    setTranscribing(v);
  }

  function setStoppingBoth(v: boolean) {
    stoppingRef.current = v;
    setStopping(v);
  }

  function updateParaAudio(fn: (prev: Array<string | null>) => Array<string | null>) {
    paraAudioRef.current = fn(paraAudioRef.current);
    setParaAudio(paraAudioRef.current);
  }

  function makeTrackedUrl(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    trackedUrlsRef.current.add(url);
    return url;
  }

  function revokeUrl(url: string | null | undefined) {
    if (!url) return;
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
    trackedUrlsRef.current.delete(url);
  }

  function revokeAllTrackedUrls() {
    trackedUrlsRef.current.forEach((u) => {
      try {
        URL.revokeObjectURL(u);
      } catch {
        /* ignore */
      }
    });
    trackedUrlsRef.current.clear();
  }

  function assignParaAudio(index: number, url: string | null) {
    const old = paraAudioRef.current[index];
    if (old && old !== url) revokeUrl(old);
    updateParaAudio((prev) => {
      const next = prev.slice();
      while (next.length <= index) next.push(null);
      next[index] = url;
      return next;
    });
  }

  function readyMessage(): string {
    return 'TinyASR ready hai. Record dabao ya audio/video file choose karo — speech model pehli baar use par download hoga (~30–38 MB) aur device par cache ho jayega.';
  }

  function saveLastLang(l: string) {
    autoLangRef.current = l;
    writePref(LS_LAST_LANG, l);
  }

  function finalizePartialNow() {
    setTranscript((prev) => mergePartial(prev));
  }

  function beginNewParagraph(): number {
    const cur = transcriptRef.current;
    const lastIdx = Math.max(0, cur.paras.length - 1);
    const last = cur.paras[lastIdx] || [];
    if (last.length > 0 || cur.open.length > 0 || cur.tail.length > 0) {
      const nextIndex = cur.paras.length;
      setTranscript((prev) => ({ paras: [...prev.paras, []], open: [], tail: [] }));
      updateParaAudio((prev) => [...prev, null]);
      return nextIndex;
    }
    return lastIdx;
  }

  // ---- engine setup --------------------------------------------------------
  function getEngine(): TinyAsrEngine {
    if (engineRef.current) return engineRef.current;
    const eng = new TinyAsrEngine();
    eng.handlers = {
      onRecognizerEvent: (p) => handlersRef.current.onRecognizerEvent?.(p),
      onFileProgress: (job, done, lang) => handlersRef.current.onFileProgress?.(job, done, lang),
      onFileDone: (job, rtf, lang) => handlersRef.current.onFileDone?.(job, rtf, lang),
      onSessionStopped: (job) => handlersRef.current.onSessionStopped?.(job),
      onWorkerError: (msg) => handlersRef.current.onWorkerError?.(msg),
      onModelProgress: (p) => handlersRef.current.onModelProgress?.(p),
      onLidReady: (langs) => handlersRef.current.onLidReady?.(langs),
      onLidError: (msg) => handlersRef.current.onLidError?.(msg),
    };
    engineRef.current = eng;
    return eng;
  }

  async function ensureEngine(): Promise<TinyAsrEngine> {
    const eng = getEngine();
    if (eng.isReady()) {
      if (phaseRef.current !== 'ready') setPhaseBoth('ready');
      return eng;
    }
    if (bootPromiseRef.current) return bootPromiseRef.current;
    setPhaseBoth('booting');
    setError(null);
    setStatus('TinyASR engine load ho raha hai… (WASM + VAD + language helper, pehli baar ~5 MB)');
    const p = (async () => {
      try {
        await eng.boot();
        if (disposedRef.current || engineRef.current !== eng) throw new Error('Engine closed');
        setPhaseBoth('ready');
        setStatus(readyMessage());
        return eng;
      } catch (err) {
        if (!disposedRef.current) {
          setPhaseBoth('error');
          setError('Engine start nahi hua: ' + errMessage(err));
          setStatus('');
        }
        throw err;
      } finally {
        bootPromiseRef.current = null;
      }
    })();
    bootPromiseRef.current = p;
    return p;
  }

  // ---- handlers invoked by the engine (via handlersRef, always fresh) ------
  handlersRef.current = {
    onRecognizerEvent: (p) => {
      if (p.job !== activeJobRef.current) return;
      setTranscript((t) => applyEvents(t, p.ev, !!p.reset));
    },
    onFileProgress: (job, done) => {
      if (job !== activeJobRef.current || modeRef.current !== 'file') return;
      const d = Math.max(0, Math.min(1, done));
      setFileProgress(d);
      setStatus(`Transcribe ho raha hai… ${pct(d)}`);
    },
    onFileDone: (job, rtf) => {
      if (job !== activeJobRef.current || modeRef.current !== 'file') return;
      setFileProgress(null);
      setTranscribingBoth(false);
      setBusyBoth(false);
      setBusyAction(null);
      const speed = rtf > 0 ? ` (${(1 / rtf).toFixed(1)}× realtime se tez)` : '';
      setStatus(`Transcription done${speed}. Word par click karke us point se audio sun sakte ho.`);
    },
    onSessionStopped: (job) => {
      if (job !== activeJobRef.current || modeRef.current !== 'record') return;
      // Only a user-initiated stop (or finalCheck replay) should land here; a cleanup stop after a
      // failed start must not overwrite the error message.
      if (!stoppingRef.current) return;
      setStoppingBoth(false);
      finalizePartialNow();
      const info = exportInfo;
      if (info && info.kind === 'record') {
        setStatus(
          'Recording final ho gayi. Transcript dekh sakte ho aur "Save audio (WAV)" se exact audio download kar sakte ho.'
        );
      }
    },
    onWorkerError: (msg) => {
      setModelProgress(null);
      setStoppingBoth(false);
      if (modeRef.current === 'file') {
        setFileProgress(null);
        setTranscribingBoth(false);
      }
      const rec = recRef.current;
      if (rec) {
        rec.done = true;
        recRef.current = null;
        recordingStoppedCleanup(rec);
        setRecording(false);
      }
      setBusyBoth(false);
      setBusyAction(null);
      setStatus('');
      setError('Speech engine error: ' + shortError(msg, 360));
    },
    onModelProgress: (p) => {
      setModelProgress(p);
    },
    onLidReady: () => {
      setLidError(null);
    },
    onLidError: (msg) => {
      setLidError(shortError(msg, 180));
    },
  };

  // ---- recording helpers ----------------------------------------------------
  function recordingStoppedCleanup(rec: RecState) {
    if (rec.mic) {
      closeMic(rec.mic);
      rec.mic = null;
    }
  }

  async function runVerdict(
    eng: TinyAsrEngine,
    x: Float32Array,
    sec: number,
    minP: number
  ): Promise<Verdict | null | undefined> {
    const sp = speechOnly(x);
    const need = sec * 16000;
    if (sp.length < need - 0.5) return undefined;
    const window = sp.slice(0, Math.max(1, Math.min(sp.length, Math.floor(need))));
    const r = await eng.detect(window);
    if (!r) return null;
    setLidInfo(formatLidInfo(r, sec, minP));
    return { ...r, sure: r.p >= minP && r.lang !== 'other' };
  }

  async function switchTo(rec: RecState, target: { lang: string; p: number }, sure = true) {
    const mi = modelIndexForLanguage(target.lang);
    const eng = engineRef.current;
    if (mi === null || !eng) return;
    const M = TINYASR_MODELS[mi];
    const liveBefore = recRef.current === rec && !rec.done;
    if (liveBefore) {
      setStatus(
        `Sun raha hoon… ${langName(target.lang)} par switch (${pct(target.p)})${
          eng.isModelLoaded(M.file) ? '' : ' — model download ho raha hai'
        }`
      );
    } else {
      setStatus(`${langName(target.lang)} ka model load ho raha hai (${pct(target.p)})…`);
    }
    try {
      await eng.ensureModel(mi);
    } catch (err) {
      setError('Model load nahi hua: ' + errMessage(err));
      return;
    }
    if (engineRef.current !== eng) return;
    setModelProgress(null);
    const live = recRef.current === rec && !rec.done;
    const stillCurrent = live || (rec.done && activeJobRef.current === rec.job && modeRef.current === 'record');
    if (!stillCurrent || rec.cleared) return;
    rec.lang = target.lang;
    rec.file = M.file;
    const langCode = variantForModel(M, target.lang, readVariant(baseLang(target.lang)));
    eng.replay(M.file, langCode, rec.chunks.map((c) => c.slice()), !live, rec.job);
    const what = `${langName(target.lang)} (${sure ? 'detected' : 'likeliest, not sure'}, ${pct(target.p)})`;
    if (live) setStatus(`Sun raha hoon… ${what}`);
    else setStatus(`Done: ${what}`);
  }

  function autoStep(rec: RecState) {
    if (!rec.auto || rec.busy || rec.done || rec.step >= TINYASR_LID_AT.length) return;
    const [sec, minP] = TINYASR_LID_AT[rec.step];
    const n = rec.chunks.reduce((a, c) => a + c.length, 0);
    if (n < sec * 16000) return;
    const eng = engineRef.current;
    if (!eng) return;
    rec.busy = true;
    const x = concatChunks(rec.chunks);
    void runVerdict(eng, x, sec, minP)
      .then((r) => {
        rec.busy = false;
        if (recRef.current !== rec || rec.done) return;
        if (r !== undefined) rec.step++;
        if (!r || !r.sure) return;
        const mi = modelIndexForLanguage(r.lang);
        if (mi === null) {
          setStatus(
            `Sun raha hoon… yeh ${langName(r.lang)} (${pct(r.p)}) jaisa lag raha hai, jiske liye abhi koi model nahi hai; ${langName(
              rec.lang
            )} par hi chal raha hoon.`
          );
          return;
        }
        if (r.lang === rec.lang) {
          rec.confirmed = true;
          saveLastLang(r.lang);
          setStatus(`Sun raha hoon… ${langName(r.lang)} (detected, ${pct(r.p)})`);
          return;
        }
        if (rec.confirmed && r.p < 0.8) return;
        saveLastLang(r.lang);
        rec.confirmed = true;
        void switchTo(rec, r, true).catch((err) => setError('Language switch fail: ' + errMessage(err)));
      })
      .catch(() => {
        rec.busy = false;
      });
  }

  async function finalCheck(rec: RecState) {
    const eng = engineRef.current;
    if (!rec.auto || rec.confirmed || !rec.chunks.length || !eng) return;
    const x = concatChunks(rec.chunks);
    const sec = speechOnly(x).length / 16000;
    if (sec < 0.5 || sec > 30) return; // long recordings were decided while recording
    let r: Verdict | null | undefined;
    try {
      r = await runVerdict(eng, x, sec, 0.6);
    } catch {
      return;
    }
    if (!r) return;
    if (activeJobRef.current !== rec.job || modeRef.current !== 'record' || rec.cleared) return;
    if (r.sure) {
      if (modelIndexForLanguage(r.lang) === null) return;
      saveLastLang(r.lang);
      if (r.lang !== rec.lang) await switchTo(rec, r, true);
      return;
    }
    const t = likeliestKnownLanguage(r);
    if (t && t.p >= TINYASR_LID_MOVE && t.lang !== rec.lang) await switchTo(rec, t, false);
  }

  function handleRecChunk(rec: RecState, x: Float32Array) {
    if (rec.done || rec.cleared || recRef.current !== rec) return;
    for (let i = 0; i < x.length; i++) {
      const v = Math.abs(x[i]);
      if (v > rec.peak) rec.peak = v;
    }
    rec.heard += x.length;
    if (rec.heard >= 2 * 16000 && rec.peak < 0.001) {
      if (rec.raw) {
        // Some devices deliver near-silence with raw settings; retry with the browser's audio processing.
        rec.raw = false;
        rec.heard = 0;
        const oldMic = rec.mic;
        rec.mic = null;
        closeMic(oldMic);
        openMic(false, (y) => handleRecChunk(rec, y))
          .then((m) => {
            if (recRef.current === rec && !rec.done) rec.mic = m;
            else closeMic(m);
          })
          .catch((err) => {
            if (recRef.current === rec) setError('Microphone: ' + errMessage(err));
          });
      } else if (rec.heard < 2 * 16000 + x.length) {
        let info = '';
        try {
          const t = rec.mic?.stream.getAudioTracks()[0];
          const st = t && typeof t.getSettings === 'function' ? t.getSettings() : {};
          info = ` (${st.sampleRate || rec.mic?.ctx.sampleRate || '?'} Hz, peak ${
            rec.peak ? (20 * Math.log10(rec.peak)).toFixed(0) + ' dBFS' : '0'
          })`;
        } catch {
          /* ignore */
        }
        setStatus(
          `Mic se koi sound nahi aa raha${info}. Mic muted to nahi hai ya sahi input device check karo.`
        );
      }
    }
    rec.chunks.push(x.slice());
    const eng = engineRef.current;
    if (eng && !rec.done) {
      try {
        eng.postAudio(x);
      } catch {
        /* engine closed */
      }
    }
    if (rec.auto) autoStep(rec);
  }

  async function handleMicClick() {
    if (recRef.current) {
      stopRecording();
      return;
    }
    if (busyRef.current || transcribingRef.current || stoppingRef.current) return;
    setError(null);
    setLidInfo(null);
    setExportInfo(null);
    setBusyBoth(true);
    setBusyAction('boot');
    let rec: RecState | null = null;
    try {
      const eng = await ensureEngine();
      const choice = modelChoiceRef.current;
      const auto = choice === 'auto';
      const startLang = auto ? autoLangRef.current : selectedLangRef.current;
      const mi = auto ? modelIndexForLanguage(startLang) : choice;
      if (mi === null || typeof mi !== 'number' || !TINYASR_MODELS[mi]) {
        throw new Error('Is language ke liye koi TinyASR model nahi hai.');
      }
      const M = TINYASR_MODELS[mi];
      const langCode = variantForModel(M, startLang, readVariant(baseLang(startLang)));
      setBusyAction('model');
      setStatus(`${M.name} model load ho raha hai…`);
      await eng.ensureModel(mi);
      if (engineRef.current !== eng) throw new Error('Engine closed');
      setModelProgress(null);
      const pi = beginNewParagraph();
      const job = ++jobSeqRef.current;
      activeJobRef.current = job;
      modeRef.current = 'record';
      rec = {
        job,
        chunks: [],
        auto,
        lang: startLang,
        file: M.file,
        step: 0,
        busy: false,
        done: false,
        confirmed: false,
        cleared: false,
        paraIndex: pi,
        mic: null,
        raw: true,
        peak: 0,
        heard: 0,
      };
      recRef.current = rec;
      eng.startSession(M.file, langCode, job);
      setBusyAction('mic');
      setStatus('Microphone permission aur audio input taiyaar ho raha hai…');
      const mic = await openMic(true, (x) => handleRecChunk(rec as RecState, x));
      if (recRef.current !== rec || rec.done) {
        closeMic(mic);
        return;
      }
      rec.mic = mic;
      setRecSeconds(0);
      setRecording(true);
      setBusyBoth(false);
      setBusyAction(null);
      setStatus(
        auto
          ? `Sun raha hoon… (${langName(startLang)}, language detect ho rahi hai)`
          : `Sun raha hoon… (${langName(langCode)})`
      );
    } catch (err) {
      if (rec) {
        rec.done = true;
        recordingStoppedCleanup(rec);
        if (recRef.current === rec) recRef.current = null;
        try {
          engineRef.current?.stopSession();
        } catch {
          /* ignore */
        }
      }
      setModelProgress(null);
      setRecording(false);
      setBusyBoth(false);
      setBusyAction(null);
      setStatus('');
      setError('Recording start nahi hui: ' + errMessage(err));
    }
  }

  function stopRecording() {
    const rec = recRef.current;
    if (!rec) return;
    rec.done = true;
    recRef.current = null;
    recordingStoppedCleanup(rec);
    setRecording(false);
    const totalSamples = rec.chunks.reduce((a, c) => a + c.length, 0);
    if (totalSamples > 0) {
      try {
        const blob = wavFromChunks(rec.chunks);
        const url = makeTrackedUrl(blob);
        assignParaAudio(rec.paraIndex, url);
        activeAudioParaRef.current = rec.paraIndex;
        pendingSeekRef.current = null;
        setAudioSrc(url);
      } catch {
        /* playback URL could not be created; download still works */
      }
      setExportInfo({ kind: 'record', durationSec: totalSamples / 16000, chunks: rec.chunks.slice() });
      setRecSeconds(totalSamples / 16000);
    }
    const eng = engineRef.current;
    if (eng) {
      setStoppingBoth(true);
      try {
        eng.stopSession();
      } catch {
        setStoppingBoth(false);
      }
    }
    setModelProgress(null);
    setStatus(
      totalSamples > 0
        ? 'Recording ruk gayi — transcript finalize ho raha hai…'
        : 'Recording ruk gayi — koi audio nahi mila.'
    );
    if (rec.auto) {
      void finalCheck(rec).catch((err) => setError('Language check fail: ' + errMessage(err)));
    }
  }

  // ---- file transcription ----------------------------------------------------
  async function handleFile(file: File) {
    if (stoppingRef.current) {
      setError('Recording finalize ho rahi hai — ek second ruk kar file try karo.');
      return;
    }
    if (recRef.current) {
      setError('Pehle recording stop karo, phir file choose karo.');
      return;
    }
    if (busyRef.current || transcribingRef.current) return;
    if (!file || file.size === 0) {
      setError('File khaali hai.');
      return;
    }
    setError(null);
    setLidInfo(null);
    setFileProgress(null);
    setBusyBoth(true);
    setBusyAction('boot');
    let pendingAudio: Float32Array | null = null;
    try {
      const eng = await ensureEngine();
      setBusyAction('decode');
      setStatus(`File decode ho rahi hai — ${file.name}`);
      pendingAudio = await decodeAudioFileTo16k(file);
      if (engineRef.current !== eng) throw new Error('Engine closed');
      const x = pendingAudio;
      const durationSec = x.length / 16000;
      // Switch UI to file mode: revoke old audio URLs, reset transcript, load original file in player.
      revokeAllTrackedUrls();
      const fileUrl = makeTrackedUrl(file);
      activeJobRef.current = -1;
      setTranscript({ paras: [[]], open: [], tail: [] });
      updateParaAudio(() => [fileUrl]);
      activeAudioParaRef.current = 0;
      pendingSeekRef.current = null;
      setActiveWord(null);
      setAudioSrc(fileUrl);
      setLidInfo(null);
      setExportInfo({
        kind: 'file',
        originalName: file.name,
        originalFile: file,
        fileAudio: x.slice(),
        durationSec,
      });

      const choice = modelChoiceRef.current;
      let mi: number;
      let M: TinyAsrModelInfo;
      let langCode: string;

      if (choice !== 'auto') {
        mi = choice;
        M = TINYASR_MODELS[mi];
        langCode = variantForModel(M, selectedLangRef.current, readVariant(baseLang(selectedLangRef.current)));
        setBusyAction('model');
        setStatus(`${M.name} model load ho raha hai…`);
        await eng.ensureModel(mi);
      } else {
        setStatus('Language detect ho raha hai (tinylid)…');
        await eng.ensureLid();
        const sp = speechOnly(x).length / 16000;
        let r: Verdict | null | undefined = null;
        let first: Verdict | null | undefined = null;
        const windows: Array<[number, number]> = [];
        const top = Math.min(30, sp);
        if (top > 0) windows.push([top, 0.6]);
        for (const pair of [...TINYASR_LID_AT].reverse()) windows.push([pair[0], pair[1]]);
        for (const [sec, minP] of windows) {
          if (sec < 0.5) continue;
          const got = await runVerdict(eng, x, sec, minP);
          first = first || got;
          r = got;
          if (got && got.sure) break;
        }
        let chosenLang: string | null = null;
        if (r && r.sure && modelIndexForLanguage(r.lang) !== null) {
          chosenLang = r.lang;
          saveLastLang(r.lang);
          setStatus(`Detected ${langName(r.lang)} (${pct(r.p)})…`);
        }
        if (!chosenLang) {
          const t = first && !first.sure ? likeliestKnownLanguage(first) : null;
          const saved = readSavedLastLang();
          if (t && (t.p >= TINYASR_LID_MOVE || !saved)) {
            chosenLang = t.lang;
            setStatus(`Language clear nahi hai; likeliest ${langName(chosenLang)} (${pct(t.p)}) use ho rahi hai…`);
          } else {
            chosenLang =
              saved || (modelIndexForLanguage(uiPrefLang()) !== null ? uiPrefLang() : 'en');
            setStatus(
              r && r.sure
                ? `Yeh ${langName(r.lang)} lag raha hai jiske liye abhi model nahi hai; ${langName(chosenLang)} use kar raha hoon…`
                : `Language clear nahi hai; ${langName(chosenLang)} use kar raha hoon…`
            );
          }
        }
        const idx = modelIndexForLanguage(chosenLang);
        if (idx === null) throw new Error('Language ke liye model nahi mila: ' + chosenLang);
        mi = idx;
        M = TINYASR_MODELS[mi];
        langCode = variantForModel(M, chosenLang, readVariant(baseLang(chosenLang)));
        setBusyAction('model');
        setStatus(`${M.name} model load ho raha hai…`);
        await eng.ensureModel(mi);
      }

      if (engineRef.current !== eng) throw new Error('Engine closed');
      setModelProgress(null);
      const job = ++jobSeqRef.current;
      activeJobRef.current = job;
      modeRef.current = 'file';
      setTranscribingBoth(true);
      setFileProgress(0);
      setBusyAction('file');
      setStatus('Transcribe ho raha hai… 0%');
      // transcribe() takes ownership of x (transferred to the worker); exportInfo holds its own copy.
      eng.transcribe(M.file, langCode, x, job);
    } catch (err) {
      setModelProgress(null);
      setFileProgress(null);
      setTranscribingBoth(false);
      setBusyBoth(false);
      setBusyAction(null);
      setStatus('');
      setError('File transcribe nahi hui: ' + errMessage(err));
    }
  }

  async function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) await handleFile(f);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer?.files && e.dataTransfer.files[0];
    if (f) void handleFile(f);
  }

  // ---- audio playback / word click ------------------------------------------
  function applyPendingSeek(el: HTMLAudioElement) {
    const t = pendingSeekRef.current;
    if (t == null) return;
    pendingSeekRef.current = null;
    const run = () => {
      try {
        el.currentTime = t;
      } catch {
        /* ignore */
      }
      try {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        /* ignore */
      }
    };
    if (el.readyState >= 1) run();
    else {
      const onMeta = () => {
        el.removeEventListener('loadedmetadata', onMeta);
        run();
      };
      el.addEventListener('loadedmetadata', onMeta);
    }
  }

  function playFrom(pi: number, _wordIndex: number, w: TinyAsrWord) {
    const url = paraAudioRef.current[pi];
    const el = audioRef.current;
    if (!url || !el) return;
    const t = Number.isFinite(w.start) ? Math.max(0, w.start) : 0;
    if (audioSrc === url) {
      try {
        el.currentTime = t;
      } catch {
        /* ignore */
      }
      try {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        /* ignore */
      }
    } else {
      pendingSeekRef.current = t;
      activeAudioParaRef.current = pi;
      setAudioSrc(url);
    }
  }

  function handleTimeUpdate() {
    const el = audioRef.current;
    if (!el) return;
    const t = el.currentTime;
    const pi = activeAudioParaRef.current;
    const words = transcriptRef.current.paras[pi] || [];
    let found: { pi: number; i: number } | null = null;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!w || isNewlineText(w.text)) continue;
      if (Number.isFinite(w.start) && w.start <= t + 0.012) found = { pi, i };
      else if (Number.isFinite(w.start) && w.start > t + 0.012) break;
    }
    setActiveWord((prev) =>
      prev && found && prev.pi === found.pi && prev.i === found.i ? prev : prev === null && found === null ? prev : found
    );
  }

  // ---- export / transcript actions ------------------------------------------
  const finalParas = useMemo(() => transcriptToParas(transcript), [transcript]);
  const transcriptText = useMemo(() => paragraphsToText(finalParas), [finalParas]);
  const srtText = useMemo(() => buildSrt(finalParas), [finalParas]);
  const wordCount = useMemo(() => {
    let n = 0;
    for (const p of finalParas) {
      for (const w of p) if (w && typeof w.text === 'string' && w.text.trim() && !isNewlineText(w.text)) n++;
    }
    return n;
  }, [finalParas]);
  const hasText = transcriptText.trim().length > 0;
  const locked = busy || recording || transcribing || stopping;

  async function copyTranscript() {
    if (!transcriptText) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(transcriptText);
      } else {
        throw new Error('clipboard unavailable');
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = transcriptText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } else {
          setError('Copy nahi ho paya — TXT download karo.');
        }
      } catch {
        setError('Copy nahi ho paya — TXT download karo.');
      }
    }
  }

  function downloadTxt() {
    if (!hasText) return;
    try {
      triggerDownload(new Blob([transcriptText + '\n'], { type: 'text/plain;charset=utf-8' }), transcriptFilename());
    } catch (err) {
      setError('TXT save nahi hua: ' + errMessage(err));
    }
  }

  function downloadSrt() {
    if (!srtText.trim()) return;
    try {
      triggerDownload(new Blob([srtText], { type: 'application/x-subrip;charset=utf-8' }), srtFilename());
    } catch (err) {
      setError('SRT save nahi hua: ' + errMessage(err));
    }
  }

  /**
   * The Android shim hands downloads to the native bridge as base64 through a JS interface, so very
   * large files would mean several copies in memory. In a regular browser the anchor download has no
   * such limit; on Android we refuse oversized downloads with a clear message instead of risking OOM.
   */
  function tooLargeForAndroid(bytes: number, limitMb: number): boolean {
    try {
      if (typeof window === 'undefined' || !(window as unknown as { AruuNative?: unknown }).AruuNative) return false;
      return bytes > limitMb * 1024 * 1024;
    } catch {
      return false;
    }
  }

  function saveRecordingAudio() {
    if (!exportInfo || exportInfo.kind !== 'record') return;
    const bytes = 44 + exportInfo.durationSec * 16000 * 2;
    if (tooLargeForAndroid(bytes, 80)) {
      setError(`Recording bahut lambi hai (${formatMB(bytes)}) — Android download bridge ki limit ~80 MB hai.`);
      return;
    }
    try {
      triggerDownload(wavFromChunks(exportInfo.chunks), recordingWavFilename());
    } catch (err) {
      setError('WAV save nahi hua: ' + errMessage(err));
    }
  }

  function saveFileWav() {
    if (!exportInfo || exportInfo.kind !== 'file') return;
    const bytes = 44 + exportInfo.durationSec * 16000 * 2;
    if (tooLargeForAndroid(bytes, 80)) {
      setError(`16 kHz WAV bahut badi hai (${formatMB(bytes)}) — Android download bridge ki limit ~80 MB hai.`);
      return;
    }
    try {
      triggerDownload(wavFromChunks([exportInfo.fileAudio]), uploadWavFilename(exportInfo.originalName));
    } catch (err) {
      setError('WAV save nahi hua: ' + errMessage(err));
    }
  }

  function saveOriginalFile() {
    if (!exportInfo || exportInfo.kind !== 'file') return;
    if (tooLargeForAndroid(exportInfo.originalFile.size, 50)) {
      setError(
        `Original file bahut badi hai (${formatMB(exportInfo.originalFile.size)}) — Android WebView bridge ~50 MB tak hi save kar sakta hai. 16 kHz WAV download try karo.`
      );
      return;
    }
    try {
      triggerDownload(exportInfo.originalFile, exportInfo.originalName || 'aruu-tinyasr-audio');
    } catch (err) {
      setError('Original file save nahi hui: ' + errMessage(err));
    }
  }

  function clearTranscript() {
    if (recRef.current || transcribingRef.current || busyRef.current || stoppingRef.current) return;
    activeJobRef.current = -1;
    modeRef.current = 'idle';
    recRef.current = null;
    setTranscript(EMPTY_TRANSCRIPT);
    updateParaAudio(() => [null]);
    revokeAllTrackedUrls();
    setAudioSrc(null);
    setActiveWord(null);
    setLidInfo(null);
    setError(null);
    setRecSeconds(0);
    setFileProgress(null);
    setExportInfo(null);
    if (phaseRef.current === 'ready') setStatus(readyMessage());
  }

  async function handleClearCache() {
    const eng = engineRef.current;
    if (!eng) {
      setCacheMsg('Abhi tak koi model download nahi hua.');
      return;
    }
    const n = await eng.clearModelCache();
    setCacheMsg(
      n > 0
        ? `${n} cached model file Downloads cache se hata diye.`
        : 'Cache me koi model file nahi mili (ya Cache Storage available nahi hai).'
    );
  }

  // ---- preferences changes ----------------------------------------------------
  function handleModelSelect(e: React.ChangeEvent<HTMLSelectElement>) {
    const v = e.target.value;
    const next: ModelChoice = v === 'auto' ? 'auto' : Number(v);
    if (typeof next === 'number' && (!Number.isInteger(next) || next < 0 || next >= TINYASR_MODELS.length)) return;
    setModelChoice(next);
    writePref(LS_MODEL, next === 'auto' ? 'auto' : String(next));
    if (typeof next === 'number') {
      const M = TINYASR_MODELS[next];
      const lang = initialLangForModel(M);
      setSelectedLang(lang);
      writePref(LS_LANG, lang);
    }
    setLidInfo(null);
    setError(null);
    if (!locked && phaseRef.current === 'ready') setStatus(readyMessage());
  }

  function handleLangSelect(e: React.ChangeEvent<HTMLSelectElement>) {
    const v = e.target.value;
    setSelectedLang(v);
    writePref(LS_LANG, v);
    if (/[-_]/.test(v)) writePref(LS_VARIANT_PREFIX + baseLang(v), v);
  }

  // ---- effects ----------------------------------------------------------------
  useEffect(() => {
    return () => {
      disposedRef.current = true;
      const rec = recRef.current;
      recRef.current = null;
      if (rec) recordingStoppedCleanup(rec);
      const eng = engineRef.current;
      engineRef.current = null;
      if (eng) {
        try {
          eng.dispose();
        } catch {
          /* ignore */
        }
      }
      revokeAllTrackedUrls();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const rec = recRef.current;
      if (!rec) return;
      const samples = rec.chunks.reduce((a, c) => a + c.length, 0);
      setRecSeconds(samples / 16000);
    }, 400);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (!audioSrc) return;
    setActiveWord(null);
    const el = audioRef.current;
    if (!el) return;
    if (pendingSeekRef.current != null && (audioSrc === el.getAttribute('src') || el.src === audioSrc)) {
      applyPendingSeek(el);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioSrc]);

  // ---- render helpers ---------------------------------------------------------
  const phaseLabel =
    phase === 'booting'
      ? 'Load ho raha hai…'
      : phase === 'ready'
        ? 'Ready'
        : phase === 'error'
          ? 'Error'
          : 'Idle';
  const phaseBadgeClass =
    phase === 'ready'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : phase === 'error'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
        : phase === 'booting'
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
          : 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-300/40 dark:border-white/10';

  const hasCommittedWords = transcript.paras.some((p) => p.length > 0);
  const partialWords = transcript.open.length + transcript.tail.length;
  const overallEmpty = !hasCommittedWords && partialWords === 0;

  const modelPct =
    modelProgress && modelProgress.phase === 'download' && modelProgress.total
      ? Math.max(0, Math.min(1, (modelProgress.loaded || 0) / modelProgress.total))
      : null;

  const recordLabel = recording
    ? `Recording stop karo · ${formatClock(recSeconds)}`
    : stopping
      ? 'Finalize ho raha hai…'
      : busy && (busyAction === 'boot' || busyAction === 'model' || busyAction === 'mic')
        ? 'Taiyaar ho raha hai…'
        : 'Record karo';

  const recordBytes = exportInfo && exportInfo.kind === 'record' ? 44 + exportInfo.durationSec * 16000 * 2 : 0;
  const showAudioDownload =
    exportInfo !== null || (paraAudio.length > 0 && paraAudio.some((u) => !!u));

  return (
    <div
      className={`space-y-4 ${dragOver ? 'ring-2 ring-fuchsia-500/60 rounded-2xl' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragOver(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Hero */}
      <div className="rounded-2xl border border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-500/10 via-white to-pink-500/10 dark:via-white/[0.02] p-4 sm:p-5 space-y-2">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 shrink-0 rounded-2xl bg-gradient-to-br from-fuchsia-600 to-pink-600 text-white flex items-center justify-center shadow-md">
            <AudioWaveform className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              TinyASR Studio — On-device Speech to Text
              <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                100% on-device
              </span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              Official TinyASR WebAssembly engine se live mic recording aur audio/video file transcription — model ek baar
              download hone ke baad offline bhi chalta hai. Har recording ka audio 16 kHz WAV me download bhi kar sakte ho.
            </p>
          </div>
        </div>
      </div>

      {/* Engine + status */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Cpu className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" /> Speech Engine
          </div>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${phaseBadgeClass}`}>
            {phaseLabel}
          </span>
        </div>

        {phase === 'booting' && (
          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-fuchsia-500 to-pink-500 animate-pulse" />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              WASM runtime + VAD + language helper load ho rahe hain (sirf pehli baar)…
            </div>
          </div>
        )}

        {modelProgress && (
          <div className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/5 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <span className="truncate">
                {modelProgress.phase === 'download'
                  ? `${modelProgress.fromCache ? 'Cache se load' : 'Download'}: ${modelProgress.file}`
                  : modelProgress.phase === 'unzip'
                    ? `Unpack: ${modelProgress.file}`
                    : `Load: ${modelProgress.file}`}
              </span>
              {modelPct != null && (
                <span className="tabular-nums shrink-0">{Math.round(modelPct * 100)}%</span>
              )}
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-pink-500 transition-[width] duration-150 ${
                  modelPct == null ? 'w-1/2 animate-pulse' : ''
                }`}
                style={modelPct != null ? { width: `${Math.round(modelPct * 100)}%` } : undefined}
              />
            </div>
            {modelProgress.phase === 'download' && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {formatMB(modelProgress.loaded || 0)} / {formatMB(modelProgress.total || 0)} · pehli baar internet se
                download, phir device cache se
              </div>
            )}
          </div>
        )}

        {fileProgress != null && transcribing && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> Transcribe ho raha hai…
              </span>
              <span className="tabular-nums">{Math.round(fileProgress * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-pink-500 transition-[width] duration-150"
                style={{ width: `${Math.round(fileProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] sm:text-xs text-rose-700 dark:text-rose-300"
          >
            <CircleAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words leading-relaxed">{shortError(error, 520)}</span>
          </div>
        )}

        {status && (
          <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-fuchsia-600 dark:text-fuchsia-300" />
            <span>{status}</span>
          </div>
        )}

        {lidInfo && (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed break-words">{lidInfo}</div>
        )}
        {lidError && (
          <div className="text-[11px] text-amber-600 dark:text-amber-300 leading-relaxed">
            tinylid (auto language detect) load nahi hua — saved language use hogi. {lidError}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Model / Language mode
            </span>
            <select
              value={modelChoice === 'auto' ? 'auto' : String(modelChoice)}
              onChange={handleModelSelect}
              disabled={locked}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.04] px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-fuchsia-500 disabled:opacity-60"
            >
              <option value="auto">Auto-detect language (tinylid)</option>
              {TINYASR_MODELS.map((m, i) => (
                <option key={m.file} value={String(i)}>
                  {m.name} — ~{m.mb} MB
                </option>
              ))}
            </select>
          </label>

          {manualModel ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Language / Script in {manualModel.name}
              </span>
              <select
                value={selectedLang}
                onChange={handleLangSelect}
                disabled={locked}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.04] px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-fuchsia-500 disabled:opacity-60"
              >
                {manualModel.langs.map((l) => (
                  <option key={l} value={l}>
                    {langName(l)} ({l})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 px-3 py-2.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <Languages className="w-4 h-4 shrink-0 text-fuchsia-600 dark:text-fuchsia-300" />
              <span>
                tinylid bolne ki bhasha pehchan kar sahi model khud chunta hai; recording ke beech bhasha badle to session
                replay hota hai.
              </span>
            </div>
          )}
        </div>

        {manualModel ? (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            <span className="font-semibold text-slate-700 dark:text-slate-200">{manualModel.file}</span> · download ~
            {manualModel.mb} MB (gzip) · languages: {manualModel.langs.join(', ')}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            37 speech models (English, Hindi, Marathi, Urdu, Bengali, Tamil, Telugu, Arabic, Chinese, Spanish, French,
            German, Russian, Japanese aur zyada). Model pehli baar use par download hota hai (~30–38 MB), phir cache se
            turant load hota hai.
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {recording ? (
            <button
              type="button"
              onClick={handleMicClick}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white text-xs sm:text-sm font-bold shadow-sm"
            >
              <Square className="w-4 h-4" /> {recordLabel}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleMicClick()}
              disabled={locked}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-xs sm:text-sm font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {stopping || (busy && (busyAction === 'boot' || busyAction === 'model' || busyAction === 'mic')) ? (
                <LoaderCircle className="w-4 h-4 animate-spin" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
              {recordLabel}
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={locked}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold hover:border-fuchsia-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy && busyAction === 'file' ? (
              <LoaderCircle className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            {busy && busyAction === 'file' ? 'Transcribe ho rahi hai…' : 'Audio / video file choose karo'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*,.wav,.mp3,.m4a,.ogg,.opus,.webm,.flac,.aac,.mp4,.mov,.mkv"
            className="hidden"
            onChange={(e) => void handleFileInput(e)}
            disabled={locked}
          />

          <button
            type="button"
            onClick={clearTranscript}
            disabled={locked || !hasText}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold hover:border-rose-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" /> Clear transcript
          </button>
        </div>

        <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Recording ke liye microphone permission chahiye (Android permission popup). Audio/video file ko is card par
          drag &amp; drop bhi kar sakte ho. {dragOver ? ' Chhodo (drop) karo!' : ''}
        </div>

        {recording && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
            Sun raha hoon… {formatClock(recSeconds)}
            {manualModel ? ` · ${langName(selectedLang)}` : ' · language auto-detect ho rahi hai'}
          </div>
        )}

        {transcribing && (
          <div className="flex items-center gap-2 rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 px-3 py-2 text-xs font-semibold text-fuchsia-700 dark:text-fuchsia-300">
            <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> File transcribe ho rahi hai…
          </div>
        )}
      </div>

      {/* Transcript */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <FileText className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" /> Transcript
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {wordCount} words
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void copyTranscript()}
              disabled={locked || !hasText}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-fuchsia-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={downloadTxt}
              disabled={locked || !hasText}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-fuchsia-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" /> TXT
            </button>
            <button
              type="button"
              onClick={downloadSrt}
              disabled={locked || !srtText.trim()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-fuchsia-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Captions className="w-3.5 h-3.5" /> SRT
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-black/25 p-3 sm:p-4 min-h-[150px] max-h-[420px] overflow-y-auto text-sm leading-relaxed text-slate-800 dark:text-slate-100">
          {overallEmpty ? (
            <div className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm leading-relaxed">
              Abhi koi transcript nahi hai. <span className="font-semibold">Record karo</span> aur bolna shuru karo, ya{' '}
              <span className="font-semibold">audio/video file choose karo</span> — transcript yahan live aayega.
              {phase === 'idle' ? ' Engine pehli baar use par load hoga.' : ''}
            </div>
          ) : (
            <div className="space-y-2">
              {transcript.paras.map((p, pi) =>
                p.length === 0 ? null : (
                  <p key={pi} className="whitespace-pre-wrap break-words">
                    <WordList
                      words={p}
                      paraIndex={pi}
                      activeIndex={activeWord && activeWord.pi === pi ? activeWord.i : null}
                      clickable={!!paraAudio[pi]}
                      onWordClick={playFrom}
                    />
                  </p>
                )
              )}
              {(transcript.open.length > 0 || transcript.tail.length > 0) && (
                <p className="whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300">
                  {hasCommittedWords && transcript.open.length > 0 && !transcript.open[0].join ? ' ' : ''}
                  <WordList words={transcript.open} />
                  {(hasCommittedWords || transcript.open.length > 0) &&
                  transcript.tail.length > 0 &&
                  !transcript.tail[0].join
                    ? ' '
                    : ''}
                  <WordList words={transcript.tail} />
                  {recording && <span className="ml-0.5 inline-block w-1.5 h-4 align-middle bg-fuchsia-500 animate-pulse" />}
                </p>
              )}
            </div>
          )}
        </div>

        {audioSrc && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <AudioLines className="w-3.5 h-3.5 text-fuchsia-600 dark:text-fuchsia-300" />
              Audio player {exportInfo?.kind === 'file' ? `· ${exportInfo.originalName}` : '· recording (16 kHz WAV)'}
            </div>
            <audio
              key={audioSrc}
              ref={audioRef}
              src={audioSrc}
              controls
              preload="metadata"
              className="w-full h-10 rounded-lg"
              onTimeUpdate={handleTimeUpdate}
              onEnded={() => setActiveWord(null)}
              onSeeked={handleTimeUpdate}
            />
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Transcript me kisi bhi word par click karo — audio wahin se play hoga aur bolta hua word highlight rahega.
            </div>
          </div>
        )}
      </div>

      {/* Audio download */}
      {showAudioDownload && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Download className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" /> Audio download
          </div>

          {exportInfo && exportInfo.kind === 'record' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <FileAudio className="w-4 h-4 shrink-0 text-fuchsia-600 dark:text-fuchsia-300" />
                <span>
                  Recording · {formatClock(exportInfo.durationSec)} · 16 kHz mono 16-bit WAV (
                  {formatMB(recordBytes)})
                </span>
              </div>
              <button
                type="button"
                onClick={saveRecordingAudio}
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-xs sm:text-sm font-bold shadow-sm disabled:opacity-50"
              >
                <Download className="w-4 h-4" /> Save audio (WAV)
              </button>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Yahi exact audio hai jo TinyASR ne suna. Browser me file download hogi; Android app me{' '}
                <span className="font-semibold">Downloads/ARUU AI</span> folder me save hoti hai.
              </div>
            </div>
          )}

          {exportInfo && exportInfo.kind === 'file' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <FileAudio className="w-4 h-4 shrink-0 text-fuchsia-600 dark:text-fuchsia-300" />
                <span className="break-all">
                  {exportInfo.originalName} · {formatClock(exportInfo.durationSec)} ·{' '}
                  {formatMB(44 + exportInfo.durationSec * 16000 * 2)} WAV (16 kHz mono)
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={saveFileWav}
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-xs sm:text-sm font-bold shadow-sm disabled:opacity-50"
                >
                  <Download className="w-4 h-4" /> Audio WAV download karo (16 kHz)
                </button>
                <button
                  type="button"
                  onClick={saveOriginalFile}
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold hover:border-fuchsia-500/50 disabled:opacity-50"
                >
                  <Download className="w-4 h-4" /> Original file download karo
                </button>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                "Audio WAV" me wahi 16 kHz mono audio hai jo TinyASR ko diya gaya tha; "Original file" aapki upload ki hui
                original audio/video file hai. Android app me dono{' '}
                <span className="font-semibold">Downloads/ARUU AI</span> me save hoti hain.
              </div>
            </div>
          )}

          {exportInfo?.kind !== 'file' && !(exportInfo && exportInfo.kind === 'record') && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Transcript ke word par click karke audio play karo — naya recording karte hi "Save audio (WAV)" button yahan
              aa jayega.
            </div>
          )}
        </div>
      )}

      {/* Help / credits */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.02] p-4 space-y-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        <div className="flex items-start gap-2">
          <HardDriveDownload className="w-3.5 h-3.5 shrink-0 mt-0.5 text-fuchsia-600 dark:text-fuchsia-300" />
          <span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">Privacy &amp; offline:</span> audio processing
            poori tarah is device par hoti hai (TinyASR WebAssembly + tinylid + Silero VAD); koi audio server par nahi
            jaata. Speech models sirf pehli baar HuggingFace (
            <span className="font-mono">TelegramMessenger/TinyASR</span>) se download hote hain, GitHub raw mirror fallback
            ke saath, aur device ke Cache Storage me save rehte hain — isliye agla use offline bhi hota hai.
          </span>
        </div>
        <div className="flex items-start gap-2">
          <RefreshCw className="w-3.5 h-3.5 shrink-0 mt-0.5 text-fuchsia-600 dark:text-fuchsia-300" />
          <span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">Model cache:</span> har model ~30–38 MB
            (gzip) hota hai. Zarurat na ho to cache clear kar sakte ho — loaded model current session tak chalta rahega.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleClearCache()}
            disabled={busy || recording || transcribing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-fuchsia-500/50 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" /> Model cache clear karo
          </button>
          {cacheMsg && <span className="text-[11px] text-slate-500 dark:text-slate-400">{cacheMsg}</span>}
        </div>
        <div>
          <span className="font-semibold text-slate-700 dark:text-slate-200">Credits:</span> TinyASR &amp; tinylid by
          dkaraush (<span className="font-mono">github.com/dkaraush/tinyasr</span>, Apache-2.0). Engine WASM files app ke
          saath bundled hain; model files TelegramMessenger/TinyASR se aate hain.
        </div>
      </div>
    </div>
  );
};

export default TinyAsrStudioView;
