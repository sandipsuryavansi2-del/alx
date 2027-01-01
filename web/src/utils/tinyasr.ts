// Shared, DOM-free helpers for the on-device TinyASR speech-to-text feature.
// The speech engine itself is the official tinyasr WebAssembly build
// (https://github.com/dkaraush/tinyasr, Apache-2.0); see tinyasrEngine.ts.
import {
  TINYASR_LANGUAGE_NAMES,
  TINYASR_MODEL_OF,
  TINYASR_MODELS,
  type TinyAsrModelInfo,
} from './tinyasrCatalog';

export { TINYASR_LANGUAGE_NAMES, TINYASR_MODEL_OF, TINYASR_MODELS };
export type { TinyAsrModelInfo };

/** Remote mirrors for the model files. HuggingFace is primary, GitHub raw is the fallback. */
export const TINYASR_HF_MODELS_BASE = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/';
export const TINYASR_GH_MODELS_BASE = 'https://raw.githubusercontent.com/dkaraush/tinyasr/main/models/';

/** Cache Storage bucket used to keep downloaded (gzipped) model files for offline reuse. */
export const TINYASR_CACHE_NAME = 'aruu-tinyasr-models-v1';
export const TINYASR_CACHE_PREFIX = 'https://aruu.local/tinyasr-models/';

/** Model files that are not languages but are always needed by the runtime. */
export const TINYASR_HELPER_FILES = {
  vad: 'silero_vad.onnx',
  para: 'tinypar.tpar',
  lid: 'tinylid.bin',
} as const;

export function tinyAsrAssetUrls(name: string): string[] {
  const gz = name + '.gz';
  return [TINYASR_HF_MODELS_BASE + gz, TINYASR_GH_MODELS_BASE + gz];
}

export function tinyAsrModelUrls(file: string): string[] {
  return tinyAsrAssetUrls(file);
}

export function tinyAsrCacheKey(file: string): string {
  return TINYASR_CACHE_PREFIX + file;
}

/** Language codes tinylid reports that need a spelling fix before tinyasr sees them. */
const CODE_ALIASES: Record<string, string> = {
  nn: 'no-Nynorsk',
  kmr: 'ku-Kurmanji',
  ckb: 'ku-Sorani',
};

export function baseLang(lang: string): string {
  return lang.split(/[-_]/)[0].toLowerCase();
}

export function modelIndexForFile(file: string): number {
  return TINYASR_MODELS.findIndex((m) => m.file === file);
}

/**
 * Index of the speech model that recognizes `lang` (auto-detect path, same rules as
 * the official tinyasr web demo). Returns null for languages no shipped model covers.
 */
export function modelIndexForLanguage(lang: string): number | null {
  if (!lang) return null;
  if (Object.prototype.hasOwnProperty.call(TINYASR_MODEL_OF, lang)) return TINYASR_MODEL_OF[lang];
  const alias = CODE_ALIASES[lang] || lang;
  if (Object.prototype.hasOwnProperty.call(TINYASR_MODEL_OF, alias)) return TINYASR_MODEL_OF[alias];
  const b = alias.split(/[-_]/)[0].toLowerCase();
  if (Object.prototype.hasOwnProperty.call(TINYASR_MODEL_OF, b)) return TINYASR_MODEL_OF[b];
  return null;
}

/**
 * The exact language code to hand to tinyasr for a model: an explicitly picked
 * variant wins, otherwise the model's first variant for that base language.
 */
export function variantForModel(model: TinyAsrModelInfo, lang: string, picked?: string | null): string {
  const l = CODE_ALIASES[lang] || lang;
  const b = baseLang(l);
  // A variant picked by hand (e.g. hi-Deva for "hi") wins when the code is a base language.
  if (!l.includes('-') && !l.includes('_') && picked && model.langs.includes(picked) && baseLang(picked) === b) return picked;
  if (model.langs.includes(l)) return l;
  const variants = model.langs.filter((t) => baseLang(t) === b);
  return variants[0] || l;
}

export function modelCodeFor(model: TinyAsrModelInfo, lang: string, picked?: string | null): string {
  return variantForModel(model, lang, picked);
}

/** Code passed to the engine when the user selected a concrete language in the model dropdown. */
export function pickDefaultLangForModel(model: TinyAsrModelInfo, uiLang?: string, pickedByBase?: Record<string, string>): string {
  const ui = (uiLang || (typeof navigator !== 'undefined' ? navigator.language : '') || 'en').slice(0, 2).toLowerCase();
  if (model.langs.includes(ui)) {
    const picked = pickedByBase?.[baseLang(ui)];
    if (picked && model.langs.includes(picked) && baseLang(picked) === baseLang(ui)) return picked;
    return ui;
  }
  const base = model.langs.find((l) => baseLang(l) === ui);
  if (base) {
    const picked = pickedByBase?.[ui];
    if (picked && model.langs.includes(picked) && baseLang(picked) === ui) return picked;
    return base;
  }
  const firstBase = baseLang(model.langs[0] || 'en');
  const picked = pickedByBase?.[firstBase];
  if (picked && model.langs.includes(picked)) return picked;
  return model.langs[0] || 'en';
}

function intlLanguageName(code: string): string | null {
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'language' });
    return dn.of(code) || null;
  } catch {
    return null;
  }
}

export function variantLabel(tag: string): string | null {
  const parts = tag.split(/[-_]/).slice(1);
  if (!parts.length) return null;
  const ui = (typeof navigator !== 'undefined' && navigator.language) || 'en';
  const display = (type: 'script' | 'region'): Intl.DisplayNames | null => {
    try {
      return new Intl.DisplayNames([ui], { type, fallback: 'none' });
    } catch {
      return null;
    }
  };
  const known = parts.map((s) => {
    try {
      if (/^[A-Za-z]{4}$/.test(s)) return display('script')?.of(s.charAt(0).toUpperCase() + s.slice(1).toLowerCase());
      if (/^([A-Za-z]{2}|\d{3})$/.test(s)) return display('region')?.of(s);
    } catch {
      /* ignore */
    }
    return undefined;
  });
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  const labels = known.every(Boolean)
    ? (known as string[]).map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    : parts.map(cap);
  return labels.join(', ');
}

export function langName(lang: string): string {
  const exact = TINYASR_LANGUAGE_NAMES[lang];
  if (exact) return exact;
  const b = baseLang(lang);
  const localized = TINYASR_LANGUAGE_NAMES[b] || intlLanguageName(b) || b;
  const variant = variantLabel(lang);
  return variant ? `${localized} (${variant})` : localized;
}

/** Auto-detect schedule from the official demo: [seconds of speech, minimum probability]. */
export const TINYASR_LID_AT: Array<[number, number]> = [
  [1, 0.85],
  [2, 0.75],
  [5, 0.6],
  [10, 0.6],
  [20, 0.6],
];

/** Below this probability an unsure tinylid answer is treated as a guess, not a language switch. */
export const TINYASR_LID_MOVE = 0.4;

export interface TinyAsrWord {
  text: string;
  start: number;
  end: number;
  join?: boolean;
}

export interface TinyAsrEvent {
  type: string;
  words?: TinyAsrWord[];
  open?: TinyAsrWord[];
  tail?: TinyAsrWord[];
  p?: number;
}

export interface TinyAsrLidResult {
  lang: string;
  p: number;
  top: Array<{ lang: string; p: number }>;
}

export function concatChunks(chunks: Float32Array[]): Float32Array {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const x = new Float32Array(n);
  let k = 0;
  for (const c of chunks) {
    x.set(c, k);
    k += c.length;
  }
  return x;
}

/**
 * Only the speech frames (30 ms frames louder than the noise floor + 12 dB, at
 * least -55 dBFS) plus 200 ms around them, exactly like the official tinylid demo.
 */
export function speechOnly(a: Float32Array): Float32Array {
  const hop = 480;
  const nf = Math.floor(a.length / hop);
  if (!nf) return a.subarray(0, 0);
  const db = new Float32Array(nf);
  for (let f = 0; f < nf; f++) {
    let e = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) e += a[i] * a[i];
    db[f] = 10 * Math.log10(e / hop + 1e-12);
  }
  const sorted = Array.from(db).sort((x, y) => x - y);
  const floor = sorted[Math.floor(nf * 0.1)];
  const thr = Math.max(floor + 12, -55);
  const pad = Math.round(0.2 / 0.03);
  const keep = new Uint8Array(nf);
  for (let f = 0; f < nf; f++) {
    if (db[f] > thr) {
      for (let g = Math.max(0, f - pad); g <= Math.min(nf - 1, f + pad); g++) keep[g] = 1;
    }
  }
  let kept = 0;
  for (let f = 0; f < nf; f++) kept += keep[f];
  const out = new Float32Array(kept * hop);
  let o = 0;
  for (let f = 0; f < nf; f++) {
    if (keep[f]) {
      out.set(a.subarray(f * hop, (f + 1) * hop), o);
      o += hop;
    }
  }
  return out;
}

/** The likeliest tinylid answer that a shipped model can actually recognize (>= 10%). */
export function likeliestKnownLanguage(
  r: TinyAsrLidResult
): { lang: string; p: number } | null {
  for (const t of r.top) {
    if (t.p >= 0.1 && t.lang !== 'other' && modelIndexForLanguage(t.lang) !== null) return t;
  }
  return null;
}

function isNewlineWord(w: TinyAsrWord): boolean {
  return w.text === '\n' || w.text === '\n\n';
}

function needsSpaceBefore(words: TinyAsrWord[], i: number): boolean {
  if (i <= 0) return false;
  const w = words[i];
  if (w.join) return false;
  return !isNewlineWord(words[i - 1]);
}

/** Plain text from recognized words (joined/paragraph words respected). */
export function wordsToText(words: TinyAsrWord[]): string {
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (isNewlineWord(w)) {
      out += w.text;
      continue;
    }
    if (needsSpaceBefore(words, i)) out += ' ';
    out += w.text;
  }
  return out;
}

/**
 * Encode mono float samples [-1, 1] as a 16-bit PCM WAV. Used for the audio
 * download: the exact 16 kHz mono audio the model heard.
 */
export function encodeWavBytes(chunks: Float32Array[], sampleRate = 16000): Uint8Array {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const buffer = new ArrayBuffer(44 + 2 * n);
  const b = new DataView(buffer);
  const writeStr = (o: number, t: string) => {
    for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  b.setUint32(4, 36 + 2 * n, true);
  writeStr(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, sampleRate, true);
  b.setUint32(28, sampleRate * 2, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  writeStr(36, 'data');
  b.setUint32(40, 2 * n, true);
  let o = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) {
      const v = Math.max(-1, Math.min(1, c[i]));
      b.setInt16(o, v * 32767, true);
      o += 2;
    }
  }
  return new Uint8Array(buffer);
}

export function wavFromChunks(chunks: Float32Array[], sampleRate = 16000): Blob {
  const bytes = encodeWavBytes(chunks, sampleRate);
  return new Blob([bytes as unknown as BlobPart], { type: 'audio/wav' });
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function timestampSlug(d: Date = new Date()): string {
  return (
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}` +
    `-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`
  );
}

export function recordingWavFilename(d: Date = new Date()): string {
  return `aruu-tinyasr-recording-${timestampSlug(d)}.wav`;
}

export function uploadWavFilename(originalName: string, d: Date = new Date()): string {
  const base = (originalName || '')
    .replace(/\.[^./\\]+$/, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `aruu-tinyasr-${base || 'upload'}-${timestampSlug(d)}.wav`;
}

export function transcriptFilename(d: Date = new Date()): string {
  return `aruu-tinyasr-transcript-${timestampSlug(d)}.txt`;
}

export function srtFilename(d: Date = new Date()): string {
  return `aruu-tinyasr-subtitles-${timestampSlug(d)}.srt`;
}

/** Plain transcript text: paragraphs separated by a blank line. */
export function paragraphsToText(paras: TinyAsrWord[][]): string {
  return paras
    .map((p) => wordsToText(p))
    .filter((t) => t.trim().length > 0)
    .join('\n\n');
}

/** SRT timestamp: HH:MM:SS,mmm */
export function formatSrtTime(sec: number): string {
  const ms = Math.max(0, Math.round((Number.isFinite(sec) ? sec : 0) * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${String(r).padStart(3, '0')}`;
}

export interface SrtOptions {
  /** Maximum seconds a subtitle cue stays on screen. */
  maxDurationSec?: number;
  /** Approximate maximum characters per subtitle cue. */
  maxChars?: number;
}

/** Builds SubRip (.srt) subtitles from recognized words, using their real timestamps. */
export function buildSrt(paras: TinyAsrWord[][], opts: SrtOptions = {}): string {
  const maxDur = opts.maxDurationSec ?? 6;
  const maxChars = opts.maxChars ?? 84;
  const cues: Array<{ start: number; end: number; text: string }> = [];
  let cur: { start: number; end: number; text: string } | null = null;
  const flush = () => {
    if (cur && cur.text.trim()) cues.push(cur);
    cur = null;
  };
  for (const para of paras) {
    flush();
    for (const w of para) {
      if (!w || typeof w.text !== 'string') continue;
      if (isNewlineWord(w)) {
        flush();
        continue;
      }
      const text = w.text.trim();
      if (!text) continue;
      const start = Number.isFinite(w.start) ? Math.max(0, w.start) : 0;
      const end = Number.isFinite(w.end) && w.end > start ? w.end : start + 0.4;
      if (cur) {
        const nextText = cur.text + (w.join ? '' : ' ') + text;
        const c = cur as { start: number; end: number; text: string };
        if (end - c.start <= maxDur && nextText.length <= maxChars) {
          c.text = nextText;
          c.end = Math.max(c.end, end);
          continue;
        }
        flush();
      }
      cur = { start, end, text };
    }
    flush();
  }
  flush();
  return cues
    .map((c, i) => {
      const end = c.end > c.start ? c.end : c.start + 0.3;
      return `${i + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(end)}\n${c.text}`;
    })
    .join('\n\n')
    .concat(cues.length ? '\n' : '');
}

export function formatMB(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  return (bytes / 1e6).toFixed(1) + ' MB';
}
