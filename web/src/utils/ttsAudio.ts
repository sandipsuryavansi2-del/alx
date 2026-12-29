export interface TtsAudioResult {
  base64: string;
  mime: string;
}

type SaveTtsFn = (
  text: string,
  lang: string,
  rate: number,
  pitch: number
) => Promise<TtsAudioResult>;

export type SpeechLang = 'hi-IN' | 'en-IN' | 'en-US';

export function detectSpeechLang(text: string): SpeechLang {
  return /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN';
}

export function canExportTtsAudio(): boolean {
  const fn = (window as unknown as { __aruuSaveTtsAudio?: SaveTtsFn }).__aruuSaveTtsAudio;
  return typeof fn === 'function';
}

const FREE_TTS_UA =
  'Mozilla/5.0 (Linux; Android 15; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function splitForFreeTts(text: string, max = 180): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > max) {
    const candidates = [
      rest.lastIndexOf('. ', max),
      rest.lastIndexOf('! ', max),
      rest.lastIndexOf('? ', max),
      rest.lastIndexOf(' ', max),
    ];
    let cut = Math.max(...candidates);
    if (cut < max * 0.5) cut = max;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Audio decoder unavailable');
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array {
  const numChannels = channels.length;
  const length = channels[0].length;
  const blockAlign = numChannels * 2;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

async function mp3ChunksToWav(chunks: Uint8Array[]): Promise<Uint8Array> {
  const ctx = getAudioContext();
  const buffers: AudioBuffer[] = [];
  for (const chunk of chunks) {
    const copy = chunk.slice().buffer;
    buffers.push(await ctx.decodeAudioData(copy));
  }
  if (buffers.length === 0) throw new Error('No audio decoded');
  const sampleRate = buffers[0].sampleRate;
  const channels = Math.min(2, Math.max(...buffers.map((b) => b.numberOfChannels)));
  const totalFrames = buffers.reduce((n, b) => n + b.length, 0);
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    const arr = new Float32Array(totalFrames);
    let off = 0;
    for (const b of buffers) {
      arr.set(b.getChannelData(Math.min(c, b.numberOfChannels - 1)), off);
      off += b.length;
    }
    data.push(arr);
  }
  return encodeWav(data, sampleRate);
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

/**
 * Free online TTS fallback (Google Translate voice endpoint) used when the
 * phone's TTS engine cannot export audio to a file. Produces a real spoken WAV.
 */
async function synthesizeWithFreeOnlineTts(
  text: string,
  lang: string
): Promise<TtsAudioResult> {
  const tl = lang.toLowerCase().startsWith('hi') ? 'hi' : 'en';
  const chunks = splitForFreeTts(text);
  if (chunks.length === 0) throw new Error('Text empty hai.');
  const mp3Parts: Uint8Array[] = [];
  for (const chunk of chunks) {
    const url =
      'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob' +
      `&tl=${tl}&q=${encodeURIComponent(chunk)}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': FREE_TTS_UA, Accept: 'audio/mpeg' },
    });
    if (!resp.ok) throw new Error(`Free TTS HTTP ${resp.status}`);
    const data = new Uint8Array(await resp.arrayBuffer());
    if (data.length === 0) throw new Error('Free TTS returned empty audio');
    mp3Parts.push(data);
    await new Promise((resolve) => window.setTimeout(resolve, 120));
  }
  const wav = await mp3ChunksToWav(mp3Parts);
  return { base64: bytesToBase64(wav), mime: 'audio/wav' };
}

/**
 * Renders real spoken audio (never synthetic tones).
 * 1. Android TTS engine → WAV file (best quality, offline).
 * 2. If the engine cannot export files → free online TTS → decoded WAV.
 * Only available inside the ARUU Android app shell.
 */
export async function synthesizeSpeech(
  text: string,
  lang: string,
  rate = 1,
  pitch = 1
): Promise<TtsAudioResult> {
  const fn = (window as unknown as { __aruuSaveTtsAudio?: SaveTtsFn }).__aruuSaveTtsAudio;
  if (typeof fn !== 'function') {
    throw new Error('Real TTS audio export ARUU Android app me available hai (browser me nahi).');
  }
  const clean = text.replace(/[#`*]/g, '').trim();
  if (!clean) throw new Error('Text empty hai.');
  try {
    const result = await fn(clean, lang, rate, pitch);
    if (!result?.base64) throw new Error('TTS ne koi audio nahi di.');
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'TTS export failed';
    try {
      return await synthesizeWithFreeOnlineTts(clean, lang);
    } catch (fallbackErr) {
      const fallbackMsg =
        fallbackErr instanceof Error ? fallbackErr.message : 'online TTS failed';
      throw new Error(
        `${msg} · Free online TTS bhi fail: ${fallbackMsg}. Internet check karo ya Settings → Text-to-speech me voice install karo.`
      );
    }
  }
}

export function ttsResultToBlob(result: TtsAudioResult): Blob {
  const bin = atob(result.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: result.mime || 'audio/wav' });
}
