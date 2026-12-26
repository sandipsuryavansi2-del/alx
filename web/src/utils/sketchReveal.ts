/**
 * Photo → pencil sketch → shading → color illustration reveal animation.
 * Everything runs locally on-device (Canvas 2D + precomputed layers).
 */

export type SketchStyleId = 'anime' | 'pencil' | 'charcoal' | 'edge' | 'color';

// ---------------------------------------------------------------------------
// Basic image math (duplicated from SketchStudio so this module is standalone)
// ---------------------------------------------------------------------------

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function toGray(image: ImageData): Uint8ClampedArray {
  const { data } = image;
  const gray = new Uint8ClampedArray(image.width * image.height);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
  }
  return gray;
}

/** Separable sliding-window box blur for a single-channel image. */
function boxBlurGray(src: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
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
}

/** Separable box blur over RGB channels of an RGBA ImageData, returns packed RGB. */
function boxBlurRgb(src: ImageData, radius: number): Uint8ClampedArray {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(w * h * 3);
  const win = radius * 2 + 1;
  const tmp = new Float32Array(w * h * 3);
  for (let c = 0; c < 3; c++) {
    // horizontal
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let x = -radius; x <= radius; x++) {
        sum += data[(row + Math.min(w - 1, Math.max(0, x))) * 4 + c];
      }
      for (let x = 0; x < w; x++) {
        tmp[(row + x) * 3 + c] = sum / win;
        const addX = Math.min(w - 1, x + radius + 1);
        const subX = Math.max(0, x - radius);
        sum += data[(row + addX) * 4 + c] - data[(row + subX) * 4 + c];
      }
    }
    // vertical
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -radius; y <= radius; y++) {
        sum += tmp[(Math.min(h - 1, Math.max(0, y)) * w + x) * 3 + c];
      }
      for (let y = 0; y < h; y++) {
        out[(y * w + x) * 3 + c] = sum / win;
        const addY = Math.min(h - 1, y + radius + 1);
        const subY = Math.max(0, y - radius);
        sum += tmp[(addY * w + x) * 3 + c] - tmp[(subY * w + x) * 3 + c];
      }
    }
  }
  return out;
}

function sobel(gray: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(gray.length);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx =
        -gray[i - w - 1] + gray[i - w + 1] - 2 * gray[i - 1] + 2 * gray[i + 1] - gray[i + w - 1] + gray[i + w + 1];
      const gy =
        -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] + gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
      out[i] = Math.min(255, Math.hypot(gx, gy));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pencil sketch line art (same recipe as Sketch Studio)
// ---------------------------------------------------------------------------

export function computeSketchLine(
  source: ImageData,
  style: 'pencil' | 'charcoal' | 'edge',
  strength: number,
  contrast: number
): ImageData {
  const { width: w, height: h } = source;
  const gray = toGray(source);
  const inverted = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) inverted[i] = 255 - gray[i];
  const blurred = style === 'edge' ? null : boxBlurGray(inverted, w, h, Math.max(1, Math.round(strength)));
  const edges = style === 'edge' ? sobel(gray, w, h) : null;
  const out = new ImageData(w, h);
  for (let i = 0, o = 0; i < gray.length; i++, o += 4) {
    let v: number;
    if (style === 'edge') {
      v = 255 - (edges ? edges[i] : 0);
    } else {
      const g = gray[i];
      const b = blurred ? blurred[i] : 0;
      v = b >= 255 ? 255 : Math.min(255, (g * 255) / (255 - b));
      if (style === 'charcoal') v = Math.min(255, v * 0.8);
    }
    v = ((v / 255 - 0.5) * contrast + 0.5) * 255;
    v = clamp255(v);
    out.data[o] = v;
    out.data[o + 1] = v;
    out.data[o + 2] = v;
    out.data[o + 3] = 255;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Local "Color Illustration" style
// ---------------------------------------------------------------------------

/**
 * Converts a photo into a watercolor / hand-colored illustration:
 * smoothed colors + boosted saturation + posterized palette + ink line overlay.
 */
export function computeColorIllustration(
  source: ImageData,
  lineArt: ImageData,
  contrast: number
): ImageData {
  const { width: w, height: h, data } = source;
  const n = w * h;
  const radius = Math.max(2, Math.round(Math.min(w, h) / 170));
  const blurA = boxBlurRgb(source, radius);
  const blurB = boxBlurRgb(source, Math.max(1, Math.round(radius * 0.6)));
  // Mix the two blur scales for a soft painted wash.
  const rgb = new Uint8ClampedArray(n * 3);
  for (let i = 0; i < n * 3; i++) rgb[i] = blurA[i] * 0.6 + blurB[i] * 0.4;

  const gray = toGray(source);
  const edges = sobel(gray, w, h);
  const line = lineArt.data;
  const out = new ImageData(w, h);
  const od = out.data;
  const sat = 1.42;
  const q = 20; // posterize step → watercolor patches
  const cContrast = Math.max(0.85, Math.min(1.35, contrast * 0.98));

  for (let i = 0; i < n; i++) {
    const e = Math.min(1, edges[i] / 105);
    const ci = i * 3;
    const oi = i * 4;
    // Smooth color with sharper original detail blended in on strong edges.
    let r = rgb[ci] * (1 - e * 0.52) + data[oi] * (e * 0.52);
    let g = rgb[ci + 1] * (1 - e * 0.52) + data[oi + 1] * (e * 0.52);
    let b = rgb[ci + 2] * (1 - e * 0.52) + data[oi + 2] * (e * 0.52);

    // Saturation boost.
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    r = lum + (r - lum) * sat;
    g = lum + (g - lum) * sat;
    b = lum + (b - lum) * sat;

    // Contrast around mid gray + gentle brightness lift for a paper-like feel.
    r = (r - 128) * cContrast + 128 + 10;
    g = (g - 128) * cContrast + 128 + 8;
    b = (b - 128) * cContrast + 128 + 4;

    // Posterize into soft watercolor bands (keeps midtones from banding too hard).
    r = r * 0.62 + Math.round(r / q) * q * 0.38;
    g = g * 0.62 + Math.round(g / q) * q * 0.38;
    b = b * 0.62 + Math.round(b / q) * q * 0.38;

    // Ink lines from pencil layer (multiply, strong outlines).
    const ink = line[oi] / 255;
    const factor = 0.08 + 0.92 * ink;
    r *= factor;
    g *= factor;
    b *= factor;

    // Deepen the ink edge slightly for crisp comic outlines.
    if (ink < 0.45) {
      r *= 0.68;
      g *= 0.66;
      b *= 0.72;
    }

    od[oi] = clamp255(r);
    od[oi + 1] = clamp255(g);
    od[oi + 2] = clamp255(b);
    od[oi + 3] = 255;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Local "Anime" style — photo → anime illustration (cel shading + clean ink)
// ---------------------------------------------------------------------------

export interface AnimeArtResult {
  /** Full anime-style color illustration. */
  final: ImageData;
  /** Clean ink line-art on paper white (used for the drawing-process reveal). */
  line: ImageData;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Fully local photo → anime conversion (no network / no AI model needed):
 *  1. Edge-preserving 3×3 bilateral smoothing (3 passes) flattens skin & texture into
 *     clean cel-paintable surfaces while keeping hair/clothes/face edges crisp.
 *  2. Anime color grade: saturation + vibrance, contrast curve, warm luminous skin lift,
 *     highlight bloom and cool shadow tint.
 *  3. Cel shading: soft-thresholded luminance bands remap brightness into 6 anime shading
 *     levels (flat shadow / midtone / highlight blocks instead of photographic gradients).
 *  4. Ink line-art: XDoG-style difference-of-boxes + Sobel edge map drawn as deep indigo
 *     ink lines (line thickness/darkness follows the Outline Strength slider).
 */
export function computeAnimeArt(source: ImageData, strength = 6, contrast = 1.15): AnimeArtResult {
  const { width: w, height: h } = source;
  const n = w * h;
  const src = source.data;

  // ---- 1) Edge-preserving bilateral smoothing (3 passes) ----
  let curR = new Uint8ClampedArray(n);
  let curG = new Uint8ClampedArray(n);
  let curB = new Uint8ClampedArray(n);
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    curR[i] = src[o];
    curG[i] = src[o + 1];
    curB[i] = src[o + 2];
  }
  let nxtR = new Uint8ClampedArray(n);
  let nxtG = new Uint8ClampedArray(n);
  let nxtB = new Uint8ClampedArray(n);
  // Rational (Cauchy-like) range kernel ≈ exp falloff without per-neighbour Math.exp.
  const invRange = 1 / (2 * 34 * 34);

  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const y0 = y > 0 ? y - 1 : 0;
      const y1 = y < h - 1 ? y + 1 : h - 1;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const cr = curR[i];
        const cg = curG[i];
        const cb = curB[i];
        const x0 = x > 0 ? x - 1 : 0;
        const x1 = x < w - 1 ? x + 1 : w - 1;
        let wr = 0;
        let wg = 0;
        let wb = 0;
        let wsum = 0;
        for (let yy = y0; yy <= y1; yy++) {
          const row = yy * w;
          const dyEdge = yy !== y;
          for (let xx = x0; xx <= x1; xx++) {
            const dxEdge = xx !== x;
            const sw = !dyEdge && !dxEdge ? 1 : dyEdge && dxEdge ? 0.3 : 0.55;
            const j = row + xx;
            const nr = curR[j];
            const ng = curG[j];
            const nb = curB[j];
            const dr = nr - cr;
            const dg = ng - cg;
            const db = nb - cb;
            const wt = sw / (1 + (dr * dr + dg * dg + db * db) * invRange);
            wr += nr * wt;
            wg += ng * wt;
            wb += nb * wt;
            wsum += wt;
          }
        }
        const inv = 1 / wsum;
        nxtR[i] = wr * inv;
        nxtG[i] = wg * inv;
        nxtB[i] = wb * inv;
      }
    }
    const tr = curR;
    curR = nxtR;
    nxtR = tr;
    const tg = curG;
    curG = nxtG;
    nxtG = tg;
    const tb = curB;
    curB = nxtB;
    nxtB = tb;
  }

  // ---- 2) Luminance + XDoG / Sobel line maps on the flattened image ----
  const gray = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    gray[i] = 0.299 * curR[i] + 0.587 * curG[i] + 0.114 * curB[i] + 0.5;
  }
  const blurSmall = boxBlurGray(gray, w, h, 1);
  const blurLarge = boxBlurGray(gray, w, h, 3);
  const edges = sobel(gray, w, h);

  const st = Math.max(1, Math.min(12, strength));
  const lineGain = 0.72 + st * 0.04;
  const lineOpacity = Math.max(0.55, Math.min(0.98, 0.58 + st * 0.035));
  const contrastK = 0.8 + contrast * 0.22;
  const satK = 1.34 + Math.max(0, contrast - 1) * 0.12;

  const out = new ImageData(w, h);
  const od = out.data;
  const lineOut = new ImageData(w, h);
  const ld = lineOut.data;
  const BANDS = [0.72, 0.84, 0.96, 1.05, 1.12, 1.17];

  for (let i = 0, o = 0; i < n; i++, o += 4) {
    // --- anime color grade ---
    let r = (curR[i] - 128) * contrastK + 128;
    let g = (curG[i] - 128) * contrastK + 128;
    let b = (curB[i] - 128) * contrastK + 128;
    let lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lum + (r - lum) * satK;
    g = lum + (g - lum) * satK;
    b = lum + (b - lum) * satK;

    // Luminous, slightly rosy anime skin (warm midtones where R > G > B).
    const skin = r > g && g > b && r - g > 10 && g - b > 2 && lum > 70 && lum < 240;
    if (skin) {
      r = r * 1.045 + 9;
      g = g * 1.025 + 4;
      b = b * 1.01 + 3;
      lum = 0.299 * r + 0.587 * g + 0.114 * b;
    }

    // --- cel shading: soft-thresholded luminance bands ---
    let lvl = 0;
    lvl += smoothstep(46, 62, lum);
    lvl += smoothstep(92, 108, lum);
    lvl += smoothstep(138, 154, lum);
    lvl += smoothstep(186, 202, lum);
    lvl += smoothstep(228, 240, lum);
    const lo = Math.min(4, Math.floor(lvl));
    const fr = lvl - lo;
    const mult = BANDS[lo] * (1 - fr) + BANDS[lo + 1] * fr;
    r *= mult;
    g *= mult;
    b *= mult;

    // Dreamy highlight bloom (warm) + cool violet-tinted shadows.
    if (lvl >= 3) {
      const hi = Math.max(0, (lum - 175) / 80) * (0.7 + fr * 0.3);
      r += 7 * hi;
      g += 5 * hi;
      b += 1.5 * hi;
    } else if (lvl <= 1.2) {
      const sh = 1 - lvl / 1.2;
      r -= 2 * sh;
      g -= 1 * sh;
      b += 6 * sh;
    }

    // --- ink line art (XDoG dark side + Sobel core) ---
    const dog = blurLarge[i] - blurSmall[i]; // positive on dark side of an edge
    let xd = (dog - 1.8) / 11;
    if (xd < 0) xd = 0;
    else if (xd > 1) xd = 1;
    let sb = (edges[i] * lineGain - 46) / 95;
    if (sb < 0) sb = 0;
    else if (sb > 1) sb = 1;
    let core = xd * 0.88;
    if (sb > core) core = sb;
    const inkRaw = Math.min(1, core * (0.85 + st * 0.025));
    const ink = inkRaw * lineOpacity;

    if (ink > 0.01) {
      // Deep indigo ink (softer than pure black, classic anime line color).
      r = r * (1 - ink) + 26 * ink;
      g = g * (1 - ink) + 20 * ink;
      b = b * (1 - ink) + 40 * ink;
    }

    od[o] = clamp255(r);
    od[o + 1] = clamp255(g);
    od[o + 2] = clamp255(b);
    od[o + 3] = 255;

    // Line-art layer for the pencil → shading → color reveal animation.
    const lineInk = Math.min(1, core * 1.08);
    const lv = clamp255(255 - lineInk * 236);
    ld[o] = lv;
    ld[o + 1] = lv;
    ld[o + 2] = lv;
    ld[o + 3] = 255;
  }

  return { final: out, line: lineOut };
}

// ---------------------------------------------------------------------------
// Reveal animation layers
// ---------------------------------------------------------------------------

export const REVEAL_DURATION = 8.5; // seconds at 1x
export const REVEAL_STAGES = [
  { at: 0, label: 'PAPER' },
  { at: 0.05, label: 'PENCIL SKETCH' },
  { at: 0.41, label: 'SHADING' },
  { at: 0.54, label: 'COLORING' },
  { at: 0.88, label: 'FINAL ART' },
];

export function revealStageLabel(p: number): string {
  let label = REVEAL_STAGES[0].label;
  for (const s of REVEAL_STAGES) if (p >= s.at) label = s.label;
  return label;
}

export interface RevealLayers {
  width: number;
  height: number;
  lineGray: Uint8Array;
  lineBoil: Uint8Array;
  shadeGray: Uint8Array;
  colorRGB: Uint8Array;
  oLine: Uint16Array;
  oColor: Uint16Array;
  fullWidth: number;
  fullHeight: number;
  finalColor: ImageData;
  finalLine: ImageData;
  _frame?: ImageData;
}

function hash01(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function downscaleImageData(src: ImageData, tw: number, th: number): ImageData {
  const full = document.createElement('canvas');
  full.width = src.width;
  full.height = src.height;
  const fctx = full.getContext('2d');
  if (!fctx) return src;
  fctx.putImageData(src, 0, 0);
  const small = document.createElement('canvas');
  small.width = tw;
  small.height = th;
  const sctx = small.getContext('2d');
  if (!sctx) return src;
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(full, 0, 0, tw, th);
  return sctx.getImageData(0, 0, tw, th);
}

export function prepareRevealLayers(
  source: ImageData,
  strength: number,
  contrast: number,
  maxAnimDim = 780,
  style: SketchStyleId = 'pencil'
): RevealLayers {
  // Anime conversion runs the bilateral filter + line maps locally; cap its working
  // resolution so mid-range phones finish in a second or two and stay responsive.
  let work = source;
  if (style === 'anime') {
    const cap = Math.min(1, 1080 / Math.max(source.width, source.height));
    if (cap < 1) {
      work = downscaleImageData(
        source,
        Math.max(16, Math.round(source.width * cap)),
        Math.max(16, Math.round(source.height * cap))
      );
    }
  }
  const w = work.width;
  const h = work.height;
  let lineFull: ImageData;
  let colorFull: ImageData;
  if (style === 'anime') {
    const art = computeAnimeArt(work, strength, contrast);
    lineFull = art.line;
    colorFull = art.final;
  } else {
    const lineStyle = style === 'edge' || style === 'charcoal' ? style : 'pencil';
    lineFull = computeSketchLine(work, lineStyle, strength, contrast);
    colorFull = computeColorIllustration(work, lineFull, contrast);
  }

  const scale = Math.min(1, maxAnimDim / Math.max(w, h));
  const aw = Math.max(16, Math.round(w * scale));
  const ah = Math.max(16, Math.round(h * scale));
  const n = aw * ah;

  const animLineFull = downscaleImageData(lineFull, aw, ah);
  const animColorFull = downscaleImageData(colorFull, aw, ah);
  const animSrcFull = downscaleImageData(work, aw, ah);

  const lineGray = new Uint8Array(n);
  const colorRGB = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    lineGray[i] = animLineFull.data[i * 4];
    colorRGB[i * 3] = animColorFull.data[i * 4];
    colorRGB[i * 3 + 1] = animColorFull.data[i * 4 + 1];
    colorRGB[i * 3 + 2] = animColorFull.data[i * 4 + 2];
  }

  // Line "boil": subtle variation swapped every few frames for a hand-drawn feel.
  const lineBoil = new Uint8Array(n);
  for (let y = 0, i = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++, i++) {
      const v = lineGray[i];
      if (v < 240) {
        const jitter = (hash01(x, y, 7) - 0.5) * 30 + (hash01(x >> 1, y >> 1, 3) - 0.5) * 10;
        lineBoil[i] = clamp255(v + jitter);
      } else {
        lineBoil[i] = v;
      }
    }
  }

  // Graphite shading layer: line art with tonal darkening from the blurred photo luminance.
  const srcGray = toGray(animSrcFull);
  const blurLum = boxBlurGray(srcGray, aw, ah, Math.max(2, Math.round(Math.min(aw, ah) / 70)));
  const shadeGray = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const dark = 1 - blurLum[i] / 255;
    const shade = lineGray[i] - Math.pow(dark, 1.25) * 95;
    shadeGray[i] = clamp255(shade);
  }

  // Reveal order maps: hand-drawn stroke blocks for the sketch, painterly wash for color.
  const rand = mulberry32(0xa11ce);
  const oLine = new Uint16Array(n);
  const oColor = new Uint16Array(n);

  const cellW1 = Math.max(12, Math.round(aw / 13));
  const cellH1 = Math.max(12, Math.round(ah / 17));
  const cols1 = Math.ceil(aw / cellW1);
  const rows1 = Math.ceil(ah / cellH1);
  const cells1 = new Float32Array(cols1 * rows1);
  for (let i = 0; i < cells1.length; i++) cells1[i] = rand();

  const cellW2 = Math.max(16, Math.round(aw / 10));
  const cellH2 = Math.max(16, Math.round(ah / 12));
  const cols2 = Math.ceil(aw / cellW2);
  const rows2 = Math.ceil(ah / cellH2);
  const cells2 = new Float32Array(cols2 * rows2);
  for (let i = 0; i < cells2.length; i++) cells2[i] = rand();

  for (let y = 0; y < ah; y++) {
    const cy1 = Math.min(rows1 - 1, Math.floor(y / cellH1));
    const cy2 = Math.min(rows2 - 1, Math.floor(y / cellH2));
    const fy = y / ah;
    for (let x = 0; x < aw; x++) {
      const i = y * aw + x;
      const fx = x / aw;
      const cx1 = Math.min(cols1 - 1, Math.floor(x / cellW1));
      const cx2 = Math.min(cols2 - 1, Math.floor(x / cellW2));

      // Sketch: top-to-bottom + diagonal + randomized stroke blocks.
      let vl = 0.46 * fy + 0.1 * fx + 0.36 * cells1[cy1 * cols1 + cx1] + 0.08 * hash01(x, y, 11);
      vl = vl < 0 ? 0 : vl > 1 ? 1 : vl;
      oLine[i] = Math.floor(vl * 65535);

      // Color wash: sweeps in from top-left/bottom-right blocks like brush strokes.
      let vc = 0.44 * fx + 0.2 * fy + 0.3 * cells2[cy2 * cols2 + cx2] + 0.06 * hash01(x, y, 29);
      vc = vc < 0 ? 0 : vc > 1 ? 1 : vc;
      oColor[i] = Math.floor(vc * 65535);
    }
  }

  return {
    width: aw,
    height: ah,
    lineGray,
    lineBoil,
    shadeGray,
    colorRGB,
    oLine,
    oColor,
    fullWidth: w,
    fullHeight: h,
    finalColor: colorFull,
    finalLine: lineFull,
  };
}

function easeInOut(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function drawFlipbookPageFx(ctx: CanvasRenderingContext2D, w: number, h: number, p: number) {
  ctx.save();
  // Book binding shadow on the left edge.
  const bind = ctx.createLinearGradient(0, 0, Math.max(12, w * 0.055), 0);
  bind.addColorStop(0, 'rgba(0,0,0,0.28)');
  bind.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bind;
  ctx.fillRect(0, 0, Math.max(12, w * 0.055), h);
  // Page curl shading at the right edge.
  const curl = ctx.createLinearGradient(w - w * 0.045, 0, w, 0);
  curl.addColorStop(0, 'rgba(255,255,255,0)');
  curl.addColorStop(0.65, 'rgba(255,255,255,0.35)');
  curl.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = curl;
  ctx.fillRect(w - w * 0.045, 0, w * 0.045, h);
  // Page frames at stage boundaries: quick page-flip highlight sweeping across.
  const boundaries = [0.05, 0.41, 0.54, 0.88];
  for (const b of boundaries) {
    const since = p - b;
    if (since >= 0 && since < 0.055) {
      const k = since / 0.055;
      const bandX = -w * 0.15 + k * w * 1.25;
      const bandW = w * 0.24;
      const g = ctx.createLinearGradient(bandX, 0, bandX + bandW, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.65)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(bandX, 0, bandW, h);
      // shadow trailing the page flip
      const sg = ctx.createLinearGradient(bandX - w * 0.1, 0, bandX, 0);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(1, `rgba(0,0,0,${0.2 * (1 - k)})`);
      ctx.fillStyle = sg;
      ctx.fillRect(bandX - w * 0.1, 0, w * 0.1, h);
    }
  }
  ctx.restore();
}

export interface DrawRevealOptions {
  /** Boil variant toggle (swap line layer for hand-drawn jitter). */
  boil?: boolean;
  /** Draw paper/page flip effects (flipbook video look). */
  flipbook?: boolean;
}

/** Draws one animation frame at progress p (0..1) into ctx. */
export function drawRevealFrame(
  ctx: CanvasRenderingContext2D,
  layers: RevealLayers,
  progress: number,
  opts: DrawRevealOptions = {}
) {
  const canvas = ctx.canvas;
  if (canvas.width !== layers.width || canvas.height !== layers.height) {
    canvas.width = layers.width;
    canvas.height = layers.height;
  }
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  if (!layers._frame || layers._frame.width !== layers.width || layers._frame.height !== layers.height) {
    layers._frame = new ImageData(layers.width, layers.height);
  }
  const out = layers._frame.data;
  const n = layers.width * layers.height;
  const lineT = easeInOut((p - 0.05) / 0.36);
  const shadeT = easeInOut((p - 0.41) / 0.13);
  const colorT = easeInOut((p - 0.54) / 0.34);
  // Thresholds extend past the max order value so every pixel reaches full alpha at phase end.
  const lThr = lineT * (65535 + 2100);
  const sThr = shadeT * (65535 + 2100);
  const cThr = colorT * (65535 + 2300);

  const { oLine, oColor, shadeGray, colorRGB } = layers;
  const lineArr = opts.boil ? layers.lineBoil : layers.lineGray;

  // Precompute paper tone constants.
  const paperR = 247;
  const paperG = 243;
  const paperB = 236;

  if (p < 0.05) {
    // blank paper frame
    for (let i = 0, o = 0; i < n; i++, o += 4) {
      out[o] = paperR;
      out[o + 1] = paperG;
      out[o + 2] = paperB;
      out[o + 3] = 255;
    }
  } else {
    for (let i = 0, o = 0; i < n; i++, o += 4) {
      let r = paperR;
      let g = paperG;
      let b = paperB;
      if (lineT > 0) {
        const ol = oLine[i];
        if (ol < lThr) {
          let k = (lThr - ol) / 2100;
          if (k > 1) k = 1;
          let v = lineArr[i];
          if (shadeT > 0 && ol < sThr) {
            let ks = (sThr - ol) / 2100;
            if (ks > 1) ks = 1;
            v = v + (shadeGray[i] - v) * ks;
          }
          r += (v - r) * k;
          g += (v - 2 - g) * k;
          b += (v - 7 - b) * k;
        }
      }
      if (colorT > 0) {
        const oc = oColor[i];
        if (oc < cThr) {
          let k = (cThr - oc) / 2300;
          if (k > 1) k = 1;
          const ci = i * 3;
          r += (colorRGB[ci] - r) * k;
          g += (colorRGB[ci + 1] - g) * k;
          b += (colorRGB[ci + 2] - b) * k;
        }
      }
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
  }

  ctx.putImageData(layers._frame, 0, 0);
  if (opts.flipbook) drawFlipbookPageFx(ctx, layers.width, layers.height, p);
}

/** Full-resolution final color illustration as a canvas (for PNG export). */
export function layersToFinalCanvas(layers: RevealLayers): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = layers.fullWidth;
  c.height = layers.fullHeight;
  const ctx = c.getContext('2d');
  if (ctx) ctx.putImageData(layers.finalColor, 0, 0);
  return c;
}
