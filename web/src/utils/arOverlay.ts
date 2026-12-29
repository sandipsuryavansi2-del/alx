/**
 * AR overlay renderer for the "X-Ray Vision" camera effect:
 *  - glowing neon skull aligned to face landmarks
 *  - x-ray skeleton hands with 21 landmarks each
 *  - sci-fi tracking boxes + HUD
 * Pure Canvas 2D, no dependencies.
 */

export interface ArLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface ArFaceResult {
  faceLandmarks: ArLandmark[][];
}

export interface ArHandResult {
  landmarks: ArLandmark[][];
  handedness?: Array<Array<{ categoryName?: string; displayName?: string; score?: number }>>;
  handednesses?: Array<Array<{ categoryName?: string; displayName?: string; score?: number }>>;
}

export type ArThemeId = 'violet' | 'pink' | 'cyan' | 'green' | 'crimson';

export interface ArColors {
  label: string;
  swatch: string;
  primary: string;
  light: string;
  dark: string;
  rgb: [number, number, number];
}

export const AR_THEMES: Record<ArThemeId, ArColors> = {
  violet: {
    label: 'Neon Violet',
    swatch: '#a855f7',
    primary: '#b678ff',
    light: '#f0e2ff',
    dark: '#3b1670',
    rgb: [182, 120, 255],
  },
  pink: {
    label: 'Cyber Pink',
    swatch: '#ec4899',
    primary: '#ff5fd2',
    light: '#ffe2fb',
    dark: '#5c1550',
    rgb: [255, 95, 210],
  },
  cyan: {
    label: 'Ice Cyan',
    swatch: '#22d3ee',
    primary: '#38e8ff',
    light: '#dcfbff',
    dark: '#0c3a47',
    rgb: [56, 232, 255],
  },
  green: {
    label: 'Toxic Green',
    swatch: '#22c55e',
    primary: '#4dff92',
    light: '#dcffe9',
    dark: '#0c4024',
    rgb: [77, 255, 146],
  },
  crimson: {
    label: 'Blood Crimson',
    swatch: '#ef4444',
    primary: '#ff4a5e',
    light: '#ffe1e4',
    dark: '#4a0c14',
    rgb: [255, 74, 94],
  },
};

export interface ArOverlayOptions {
  skull: boolean;
  hands: boolean;
  hud: boolean;
  theme: ArThemeId;
  mirror: boolean;
  intensity: number; // 0.4 .. 1.6
  time: number; // seconds
  fps?: number;
  recording?: boolean;
  labelSuffix?: string;
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];

const PALM_BONES: Array<[number, number]> = [
  [0, 9],
  [0, 10],
  [0, 13],
];

interface P2 {
  x: number;
  y: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dist = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y);

function rgba(c: ArColors, a: number): string {
  return `rgba(${c.rgb[0]},${c.rgb[1]},${c.rgb[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function withAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) || 255;
  const g = parseInt(h.slice(2, 4), 16) || 255;
  const b = parseInt(h.slice(4, 6), 16) || 255;
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function mapPoint(w: number, h: number, lm: ArLandmark, mirror: boolean): P2 {
  const nx = mirror ? 1 - lm.x : lm.x;
  return { x: nx * w, y: lm.y * h };
}

function bboxOf(points: P2[], pad: number): { x: number; y: number; w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}

function cornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  color: string,
  lineWidth: number
) {
  const l = Math.min(len, w * 0.28, h * 0.28);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  // top-left
  ctx.moveTo(x, y + l);
  ctx.lineTo(x, y);
  ctx.lineTo(x + l, y);
  // top-right
  ctx.moveTo(x + w - l, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + l);
  // bottom-right
  ctx.moveTo(x + w, y + h - l);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - l, y + h);
  // bottom-left
  ctx.moveTo(x + l, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - l);
  ctx.stroke();
  // tiny node squares at the corners (like the video's tracking boxes)
  const s = Math.max(2, lineWidth * 1.15);
  ctx.fillStyle = color;
  for (const [cx, cy] of [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]) {
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
  }
  ctx.restore();
}

function drawTrackingBox(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  tag: string,
  c: ArColors,
  scale: number,
  t: number
) {
  const x = clamp(box.x, 4, ctx.canvas.width);
  const y = clamp(box.y, 4, ctx.canvas.height);
  const w = box.w;
  const h = box.h;
  if (w < 8 || h < 8) return;
  ctx.save();
  // faint full box
  ctx.strokeStyle = rgba(c, 0.3);
  ctx.lineWidth = Math.max(1, scale * 0.7);
  ctx.strokeRect(x, y, w, h);
  // corner brackets (bright)
  ctx.shadowColor = c.primary;
  ctx.shadowBlur = 8 * scale;
  cornerBrackets(ctx, x, y, w, h, Math.max(10, Math.min(w, h) * 0.2), rgba(c, 0.92), Math.max(1.3, scale * 1.25));
  ctx.shadowBlur = 0;

  // label chip above the box
  const fs = Math.max(9, Math.round(10 * scale));
  ctx.font = `600 ${fs}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const label = tag;
  const tw = ctx.measureText(label).width + fs * 1.1;
  const th = fs * 1.65;
  const lx = clamp(x, 4, Math.max(4, ctx.canvas.width - tw - 4));
  const ly = y - th - 3 > 4 ? y - th - 3 : y + 4;
  ctx.fillStyle = 'rgba(3,4,10,0.72)';
  ctx.fillRect(lx, ly, tw, th);
  ctx.strokeStyle = rgba(c, 0.55);
  ctx.lineWidth = Math.max(1, scale * 0.7);
  ctx.strokeRect(lx, ly, tw, th);
  // blinking status dot
  const blink = 0.55 + 0.45 * Math.sin(t * 5);
  ctx.fillStyle = rgba(c, blink);
  ctx.beginPath();
  ctx.arc(lx + fs * 0.58, ly + th / 2, fs * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba(c, 0.96);
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + fs * 1.05, ly + th / 2 + 0.5);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Neon skull
// ---------------------------------------------------------------------------

function skullOutline(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(0, -1.08);
  // right half (cranium → temple → cheekbone flare → jaw → chin)
  ctx.bezierCurveTo(0.44, -1.08, 0.86, -0.86, 0.98, -0.42);
  ctx.bezierCurveTo(1.03, -0.22, 1.0, -0.04, 0.92, 0.1);
  ctx.bezierCurveTo(0.99, 0.16, 1.0, 0.28, 0.9, 0.36);
  ctx.bezierCurveTo(0.82, 0.43, 0.8, 0.56, 0.68, 0.66);
  ctx.bezierCurveTo(0.6, 0.74, 0.58, 0.9, 0.38, 0.98);
  ctx.bezierCurveTo(0.26, 1.03, 0.12, 1.06, 0, 1.06);
  // left half (mirror)
  ctx.bezierCurveTo(-0.12, 1.06, -0.26, 1.03, -0.38, 0.98);
  ctx.bezierCurveTo(-0.58, 0.9, -0.6, 0.74, -0.68, 0.66);
  ctx.bezierCurveTo(-0.8, 0.56, -0.82, 0.43, -0.9, 0.36);
  ctx.bezierCurveTo(-1.0, 0.28, -0.99, 0.16, -0.92, 0.1);
  ctx.bezierCurveTo(-1.0, -0.04, -1.03, -0.22, -0.98, -0.42);
  ctx.bezierCurveTo(-0.86, -0.86, -0.44, -1.08, 0, -1.08);
  ctx.closePath();
}

function eyeSocketPath(
  ctx: CanvasRenderingContext2D,
  side: -1 | 1,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  yaw: number
) {
  // Slightly slanted orbit, squished a little on the far side for fake 3D.
  const persp = 1 - side * yaw * 0.16;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-side * 0.13);
  ctx.scale(rx * persp, ry);
  ctx.beginPath();
  ctx.moveTo(-0.92, -0.5);
  ctx.bezierCurveTo(-0.6, -0.95, 0.3, -1.02, 0.86, -0.62);
  ctx.bezierCurveTo(1.03, -0.34, 1.0, 0.14, 0.78, 0.5);
  ctx.bezierCurveTo(0.5, 0.9, 0.02, 0.99, -0.42, 0.85);
  ctx.bezierCurveTo(-0.84, 0.7, -1.03, 0.26, -0.98, -0.12);
  ctx.bezierCurveTo(-0.97, -0.3, -0.95, -0.4, -0.92, -0.5);
  ctx.closePath();
  ctx.restore();
}

function noseCavityPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  bottomY: number,
  halfW: number
) {
  // Piriform aperture: narrow at the bridge, wide at the base, small septum notch at the bottom.
  const h = Math.max(0.08, bottomY - topY);
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.bezierCurveTo(cx + halfW * 0.3, topY + h * 0.2, cx + halfW * 0.92, topY + h * 0.48, cx + halfW, topY + h * 0.76);
  ctx.bezierCurveTo(cx + halfW * 1.06, topY + h * 0.95, cx + halfW * 0.62, bottomY, cx + halfW * 0.3, bottomY - h * 0.02);
  ctx.bezierCurveTo(cx + halfW * 0.12, bottomY - h * 0.03, cx + halfW * 0.06, bottomY - h * 0.1, cx, bottomY - h * 0.17);
  ctx.bezierCurveTo(cx - halfW * 0.06, bottomY - h * 0.1, cx - halfW * 0.12, bottomY - h * 0.03, cx - halfW * 0.3, bottomY - h * 0.02);
  ctx.bezierCurveTo(cx - halfW * 0.62, bottomY, cx - halfW * 1.06, topY + h * 0.95, cx - halfW, topY + h * 0.76);
  ctx.bezierCurveTo(cx - halfW * 0.92, topY + h * 0.48, cx - halfW * 0.3, topY + h * 0.2, cx, topY);
  ctx.closePath();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawSkull(
  ctx: CanvasRenderingContext2D,
  landmarks: ArLandmark[],
  w: number,
  h: number,
  c: ArColors,
  opts: ArOverlayOptions,
  scalePx: number
) {
  if (landmarks.length < 455) return;
  const P = (i: number) => mapPoint(w, h, landmarks[i], opts.mirror);
  const cheekA = P(234);
  const cheekB = P(454);
  // Sort cheeks by VISUAL x so the roll angle always lies in (-90°, 90°).
  // MediaPipe 234 is the subject's right cheek; with mirror=true it lands on the visual
  // right, so using it as "left" made atan2 return ≈ ±π and rotated the skull 180° upside-down.
  const cheekL = cheekA.x <= cheekB.x ? cheekA : cheekB;
  const cheekR = cheekA.x <= cheekB.x ? cheekB : cheekA;
  const top = P(10);
  const chin = P(152);
  const nose = P(1);
  const noseBase = landmarks[4] ? P(4) : nose;
  const mouthUpper = landmarks[13] ? P(13) : P(0);
  const eyeCorners = [P(33), P(133), P(362), P(263)];
  const eyeMid = {
    x: (eyeCorners[0].x + eyeCorners[1].x + eyeCorners[2].x + eyeCorners[3].x) / 4,
    y: (eyeCorners[0].y + eyeCorners[1].y + eyeCorners[2].y + eyeCorners[3].y) / 4,
  };
  const eyePoint = (outer: number, inner: number, iris: number): P2 => {
    if (landmarks[iris]) return P(iris);
    const a = P(outer);
    const b = P(inner);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const eyeA = eyePoint(33, 133, 468);
  const eyeB = eyePoint(362, 263, 473);
  const eyeL = eyeA.x <= eyeB.x ? eyeA : eyeB;
  const eyeR = eyeA.x <= eyeB.x ? eyeB : eyeA;

  const midCheek = { x: (cheekL.x + cheekR.x) / 2, y: (cheekL.y + cheekR.y) / 2 };
  const midFace = { x: (top.x + chin.x) / 2, y: (top.y + chin.y) / 2 };
  const center = { x: midCheek.x * 0.45 + midFace.x * 0.55, y: midCheek.y * 0.45 + midFace.y * 0.55 };
  const halfCheek = Math.max(14, dist(cheekL, cheekR) / 2);
  const halfHeight = Math.max(18, dist(top, chin) / 2);
  // Roll from visually-sorted cheeks: guaranteed in (-π/2, π/2), so the skull can never flip.
  const roll = Math.atan2(cheekR.y - cheekL.y, Math.max(1, cheekR.x - cheekL.x));
  const yaw = clamp((nose.x - eyeMid.x) / halfCheek, -0.7, 0.7);
  const pitch = clamp((nose.y - eyeMid.y) / halfHeight - 0.22, -0.45, 0.45);

  const unitX = halfCheek * 1.14;
  const unitY = halfHeight * 1.04;
  const toLocal = (p: P2): P2 => ({ x: (p.x - center.x) / unitX, y: (p.y - center.y) / unitY });

  // Feature anchors derived from the real landmarks → skull stays locked to the face.
  const eyeLL = toLocal(eyeL);
  const eyeRL = toLocal(eyeR);
  const eLx = clamp(eyeLL.x, -0.62, -0.24);
  const eRx = clamp(eyeRL.x, 0.24, 0.62);
  const eyeY = clamp((eyeLL.y + eyeRL.y) / 2, -0.28, 0.02);
  const noseLoc = toLocal(nose);
  const noseBaseLoc = toLocal(noseBase);
  const mouthLoc = toLocal(mouthUpper);
  const mouthY = clamp(mouthLoc.y, 0.26, 0.62);
  const noseX = clamp(noseLoc.x, -0.2, 0.2);
  const biteY = clamp(mouthY + 0.04, 0.38, 0.64);
  const noseTop = clamp(eyeY + 0.2, -0.12, 0.18);
  const noseBottom = clamp(
    Math.max(noseBaseLoc.y + 0.02, noseLoc.y + 0.08),
    noseTop + 0.16,
    biteY - 0.19
  );

  const t = opts.time;
  const intensity = clamp(opts.intensity, 0.4, 1.6);
  const socketRx = 0.25;
  const socketRy = 0.195;
  const socketY = eyeY + 0.01;

  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(roll);
  ctx.scale(unitX, unitY);

  // Hologram flicker + rare glitch dip
  const glitch = Math.sin(t * 23.7) > 0.985 ? 0.55 : 1;
  const flicker = (0.88 + 0.1 * Math.sin(t * 11.3) + 0.04 * Math.sin(t * 37.1)) * glitch;
  const glowPx = 16 * intensity * scalePx;
  const strokeScale = 1 / Math.max(40, unitX);
  const lw = (px: number) => Math.max(0.004, px * strokeScale);
  const sideX = (side: -1 | 1) => (side < 0 ? eLx : eRx);

  // ---- translucent cranium fill ----
  skullOutline(ctx);
  const fillGrad = ctx.createRadialGradient(-yaw * 0.14, -0.46, 0.05, 0, -0.1, 1.2);
  fillGrad.addColorStop(0, rgba(c, 0.4 * flicker));
  fillGrad.addColorStop(0.52, rgba(c, 0.18 * flicker));
  fillGrad.addColorStop(1, rgba(c, 0.04 * flicker));
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // ---- clipped scanlines + inner haze inside the skull ----
  ctx.save();
  skullOutline(ctx);
  ctx.clip();
  const haze = ctx.createRadialGradient(-yaw * 0.1, -0.52, 0.02, -yaw * 0.1, -0.52, 0.82);
  haze.addColorStop(0, rgba(c, 0.26 * flicker));
  haze.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = haze;
  ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
  // Drifting scanlines
  ctx.strokeStyle = rgba(c, 0.13 * intensity);
  ctx.lineWidth = lw(0.9);
  const offset = (t * 0.12) % 0.09;
  ctx.beginPath();
  for (let yy = -1.0 + offset; yy < 1.12; yy += 0.09) {
    ctx.moveTo(-1.05, yy);
    ctx.lineTo(1.05, yy);
  }
  ctx.stroke();
  // Bright scan sweep
  const sweepY = -1.08 + ((t * 0.33) % 1) * 2.2;
  const sweep = ctx.createLinearGradient(0, sweepY - 0.12, 0, sweepY + 0.12);
  sweep.addColorStop(0, rgba(c, 0));
  sweep.addColorStop(0.5, rgba(c, 0.22));
  sweep.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = sweep;
  ctx.fillRect(-1.05, sweepY - 0.12, 2.1, 0.24);
  ctx.restore();

  // ---- glowing outer stroke (layered for cheap bloom) ----
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = c.primary;
  ctx.shadowBlur = glowPx;
  ctx.strokeStyle = rgba(c, 0.3 * flicker);
  ctx.lineWidth = lw(9);
  skullOutline(ctx);
  ctx.stroke();
  ctx.shadowBlur = glowPx * 0.5;
  ctx.strokeStyle = rgba(c, 0.55 * flicker);
  ctx.lineWidth = lw(4.6);
  skullOutline(ctx);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = withAlpha(c.light, 0.95 * flicker);
  ctx.lineWidth = lw(2.1);
  skullOutline(ctx);
  ctx.stroke();

  // ---- brow ridges (subtle) ----
  ctx.strokeStyle = withAlpha(c.primary, 0.42 * flicker);
  ctx.lineWidth = lw(1.5);
  for (const side of [-1, 1] as const) {
    const ex = sideX(side);
    ctx.beginPath();
    ctx.moveTo(side * 0.08 + yaw * 0.04, eyeY - 0.31);
    ctx.bezierCurveTo(side * 0.26, eyeY - 0.39, ex * 0.78, eyeY - 0.35, ex + side * socketRx * 0.82, eyeY - 0.15);
    ctx.stroke();
  }

  // ---- eye sockets ----
  for (const side of [-1, 1] as const) {
    const cx = sideX(side);
    const cy = socketY;
    eyeSocketPath(ctx, side, cx, cy, socketRx, socketRy, yaw);
    const socketGrad = ctx.createRadialGradient(cx - yaw * 0.03, cy - 0.02, 0.01, cx, cy, 0.34);
    socketGrad.addColorStop(0, 'rgba(4,1,12,0.98)');
    socketGrad.addColorStop(0.68, 'rgba(7,2,18,0.94)');
    socketGrad.addColorStop(1, withAlpha(c.dark, 0.8));
    ctx.fillStyle = socketGrad;
    ctx.fill();
    ctx.shadowColor = c.primary;
    ctx.shadowBlur = glowPx * 0.65;
    ctx.strokeStyle = withAlpha(c.primary, 0.95 * flicker);
    ctx.lineWidth = lw(2.3);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = withAlpha(c.light, 0.78 * flicker);
    ctx.lineWidth = lw(1.0);
    ctx.stroke();
    // Inner rim glint for depth
    ctx.strokeStyle = withAlpha(c.light, 0.32 * flicker);
    ctx.lineWidth = lw(0.9);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 0.012, socketRx * 0.64, socketRy * 0.58, -side * 0.13, Math.PI * 1.02, Math.PI * 1.62);
    ctx.stroke();
    // Ghostly eye pin-point that drifts with yaw / pitch
    const px = cx + clamp(yaw, -0.7, 0.7) * 0.06 + side * 0.008;
    const py = cy + clamp(pitch, -0.45, 0.45) * 0.04;
    const eyeGlow = ctx.createRadialGradient(px, py, 0.004, px, py, 0.1);
    eyeGlow.addColorStop(0, withAlpha(c.light, 0.92 * flicker));
    eyeGlow.addColorStop(0.32, withAlpha(c.primary, 0.45 * flicker));
    eyeGlow.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = eyeGlow;
    ctx.beginPath();
    ctx.arc(px, py, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---- nose cavity ----
  noseCavityPath(ctx, noseX, noseTop, noseBottom, 0.15);
  const noseGrad = ctx.createLinearGradient(0, noseTop, 0, noseBottom);
  noseGrad.addColorStop(0, 'rgba(4,1,12,0.97)');
  noseGrad.addColorStop(1, 'rgba(11,3,24,0.9)');
  ctx.fillStyle = noseGrad;
  ctx.fill();
  ctx.strokeStyle = withAlpha(c.primary, 0.85 * flicker);
  ctx.lineWidth = lw(1.8);
  ctx.shadowColor = c.primary;
  ctx.shadowBlur = glowPx * 0.4;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Nasal bridge highlight
  ctx.strokeStyle = withAlpha(c.light, 0.4 * flicker);
  ctx.lineWidth = lw(0.85);
  ctx.beginPath();
  ctx.moveTo(noseX, noseTop + 0.035);
  ctx.lineTo(noseX, noseBottom - 0.16);
  ctx.stroke();

  // ---- cheekbones + maxilla lines ----
  ctx.strokeStyle = withAlpha(c.primary, 0.5 * flicker);
  ctx.lineWidth = lw(1.45);
  for (const side of [-1, 1] as const) {
    const ex = sideX(side);
    // Zygomatic ridge sweeping out and down from below the socket
    ctx.beginPath();
    ctx.moveTo(ex + side * socketRx * 0.5, socketY + socketRy * 1.05);
    ctx.bezierCurveTo(side * 0.7, 0.24, side * 0.82, 0.3, side * 0.8, 0.44);
    ctx.bezierCurveTo(side * 0.75, 0.55, side * 0.64, 0.61, side * 0.56, 0.72);
    ctx.stroke();
    // Maxilla line from nose wing down beside the teeth
    ctx.beginPath();
    ctx.moveTo(noseX + side * 0.17, noseBottom - 0.02);
    ctx.quadraticCurveTo(side * 0.42, noseBottom + 0.03, side * 0.42, biteY + 0.16);
    ctx.stroke();
  }

  // ---- stencil cracks on cranium / temples ----
  ctx.strokeStyle = withAlpha(c.primary, 0.4 * flicker);
  ctx.lineWidth = lw(1.15);
  ctx.beginPath();
  ctx.moveTo(-0.16, -0.98);
  ctx.lineTo(-0.1, -0.82);
  ctx.lineTo(-0.17, -0.7);
  ctx.moveTo(0.3, -0.93);
  ctx.lineTo(0.24, -0.77);
  ctx.lineTo(0.32, -0.65);
  ctx.moveTo(-0.9, -0.64);
  ctx.lineTo(-0.79, -0.48);
  ctx.lineTo(-0.84, -0.34);
  ctx.moveTo(0.9, -0.64);
  ctx.lineTo(0.79, -0.48);
  ctx.lineTo(0.84, -0.34);
  ctx.stroke();

  // ---- teeth / jaw ----
  ctx.save();
  // Dark mouth cavity behind the teeth
  ctx.fillStyle = 'rgba(3,1,9,0.74)';
  ctx.beginPath();
  roundRectPath(ctx, -0.392, biteY - 0.195, 0.784, 0.39, 0.09);
  ctx.fill();

  const toothGap = 0.008;
  const arch = (x: number, half: number) => -0.03 * Math.pow(clamp(x / half, -1, 1), 2);
  const drawRow = (
    spec: Array<[number, number]>,
    half: number,
    direction: 'down' | 'up'
  ) => {
    const totalW = spec.reduce((acc, s) => acc + s[0], 0) + toothGap * (spec.length - 1);
    let x = -totalW / 2;
    for (let i = 0; i < spec.length; i++) {
      const [tw, th] = spec[i];
      const cx = x + tw / 2;
      const shift = arch(cx, half);
      const y = direction === 'down' ? biteY - 0.008 + shift - th : biteY + 0.008 + shift;
      ctx.fillStyle = rgba(c, (0.17 + 0.1 * Math.sin(t * 2 + i * 0.7)) * flicker + 0.05);
      ctx.strokeStyle = withAlpha(c.light, 0.74 * flicker);
      ctx.lineWidth = lw(1.05);
      ctx.beginPath();
      roundRectPath(ctx, x, y, tw, th, 0.02);
      ctx.fill();
      ctx.stroke();
      x += tw + toothGap;
    }
  };
  // Upper dental arch: outer → inner from left, then inner → outer on the right.
  const upperSpec: Array<[number, number]> = [
    [0.064, 0.1],
    [0.068, 0.112],
    [0.062, 0.14],
    [0.062, 0.128],
    [0.074, 0.142],
    [0.074, 0.142],
    [0.062, 0.128],
    [0.062, 0.14],
    [0.068, 0.112],
    [0.064, 0.1],
  ];
  const lowerSpec: Array<[number, number]> = [
    [0.062, 0.092],
    [0.064, 0.1],
    [0.058, 0.122],
    [0.058, 0.118],
    [0.066, 0.128],
    [0.066, 0.128],
    [0.058, 0.118],
    [0.058, 0.122],
    [0.064, 0.1],
    [0.062, 0.092],
  ];
  drawRow(upperSpec, 0.366, 'down');
  drawRow(lowerSpec, 0.344, 'up');
  // Gum-shade flicker line + jaw ridge under the lower teeth
  ctx.strokeStyle = withAlpha(c.primary, 0.36 * flicker);
  ctx.lineWidth = lw(1.2);
  ctx.beginPath();
  ctx.moveTo(-0.33, biteY + 0.215);
  ctx.quadraticCurveTo(0, biteY + 0.26, 0.33, biteY + 0.215);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(c.primary, 0.45 * flicker);
  ctx.lineWidth = lw(1.25);
  ctx.beginPath();
  ctx.moveTo(-0.22, 0.84);
  ctx.quadraticCurveTo(0, 0.9, 0.22, 0.84);
  ctx.stroke();
  ctx.restore();

  // ---- glitch slices (hologram vibe) ----
  const slicePhase = Math.floor(t * 9);
  if (slicePhase % 7 === 0) {
    ctx.save();
    skullOutline(ctx);
    ctx.clip();
    const gy = -0.9 + (((slicePhase * 0.37) % 1) + 1) % 1 * 1.8;
    ctx.fillStyle = withAlpha(c.light, 0.2);
    ctx.fillRect(-1.1 + yaw * 0.06, gy, 2.2, 0.035);
    ctx.restore();
  }

  // Holographic side sparks drifting off the skull
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a = i * 1.7 + t * 0.5;
    const px = Math.cos(a) * (1.05 + 0.12 * Math.sin(t * 2 + i));
    const py = ((t * 0.18 + i * 0.27) % 1) * 2.1 - 1.05;
    ctx.fillStyle = withAlpha(c.light, 0.35 + 0.25 * Math.sin(t * 3 + i));
    ctx.beginPath();
    ctx.arc(px, py, 0.024, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// X-ray hand
// ---------------------------------------------------------------------------

function drawHand(
  ctx: CanvasRenderingContext2D,
  landmarks: ArLandmark[],
  w: number,
  h: number,
  c: ArColors,
  opts: ArOverlayOptions,
  scalePx: number
) {
  if (landmarks.length < 21) return;
  const pts = landmarks.map((lm) => mapPoint(w, h, lm, opts.mirror));
  const palmScale = Math.max(10, dist(pts[0], pts[9]));
  const t = opts.time;
  const intensity = clamp(opts.intensity, 0.4, 1.6);
  const flick = 0.88 + 0.12 * Math.sin(t * 9.5 + pts[0].x * 0.01);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Translucent palm / finger x-ray aura.
  ctx.beginPath();
  const hull = [0, 1, 2, 5, 9, 13, 17];
  hull.forEach((idx, i) => {
    const p = pts[idx];
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  const palmGrad = ctx.createRadialGradient(pts[9].x, pts[9].y, 2, pts[9].x, pts[9].y, palmScale * 1.4);
  palmGrad.addColorStop(0, rgba(c, 0.2 * flick));
  palmGrad.addColorStop(1, rgba(c, 0.03));
  ctx.fillStyle = palmGrad;
  ctx.fill();
  ctx.strokeStyle = rgba(c, 0.28 * flick);
  ctx.lineWidth = Math.max(1, 1.3 * scalePx);
  ctx.stroke();

  // Anatomical bone groups:
  //  - metacarpals: wrist(0) → each knuckle (5, 9, 13, 17)
  //  - phalanges: the five finger chains
  //  - knuckle arch (5-9-13-17): drawn as a thin bright tendon, not a thick bone
  const palmLinks: Array<[number, number]> = [
    [0, 5],
    [0, 9],
    [0, 13],
    [0, 17],
  ];
  const archLinks: Array<[number, number]> = [
    [5, 9],
    [9, 13],
    [13, 17],
  ];
  const isPalmLink = (a: number, b: number) =>
    a === 0 && (b === 5 || b === 9 || b === 13 || b === 17);
  const isArchLink = (a: number, b: number) =>
    (a === 5 && b === 9) || (a === 9 && b === 13) || (a === 13 && b === 17);
  const digitLinks = HAND_CONNECTIONS.filter(([a, b]) => !isPalmLink(a, b) && !isArchLink(a, b) && !isPalmLink(b, a));

  // Soft glow pass: thick translucent bones.
  ctx.globalCompositeOperation = 'lighter';
  for (const [a, b] of [...digitLinks, ...palmLinks]) {
    const pa = pts[a];
    const pb = pts[b];
    const palm = isPalmLink(a, b);
    ctx.strokeStyle = rgba(c, (palm ? 0.13 : 0.22) * intensity * flick);
    ctx.lineWidth = palmScale * (palm ? 0.1 : 0.1);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';

  // Knuckle arch / tendons (thin, translucent).
  ctx.strokeStyle = rgba(c, (0.45 + 0.15 * Math.sin(t * 3)) * flick);
  ctx.lineWidth = Math.max(1, palmScale * 0.016);
  for (const [a, b] of archLinks) {
    const pa = pts[a];
    const pb = pts[b];
    const mx = (pa.x + pb.x) / 2;
    const my = (pa.y + pb.y) / 2 + palmScale * 0.05;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.quadraticCurveTo(mx, my, pb.x, pb.y);
    ctx.stroke();
  }

  // X-ray "bone" strokes: glowing shaft + bright core + knuckle caps.
  const drawBone = (a: number, b: number, palm: boolean) => {
    const pa = pts[a];
    const pb = pts[b];
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const tipB = b === 4 || b === 8 || b === 12 || b === 16 || b === 20;
    const trim = palm ? palmScale * 0.03 : palmScale * 0.055;
    const x1 = pa.x + ux * trim;
    const y1 = pa.y + uy * trim;
    const x2 = pb.x - ux * trim;
    const y2 = pb.y - uy * trim;
    const wBase = Math.max(1.15, palmScale * (palm ? 0.022 : tipB ? 0.03 : 0.034));
    // outer glow line
    ctx.strokeStyle = rgba(c, (palm ? 0.42 : 0.78) * flick);
    ctx.lineWidth = wBase * 2.5;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
    // bone shaft
    ctx.strokeStyle = withAlpha(c.light, (palm ? 0.82 : 0.94) * flick);
    ctx.lineWidth = wBase;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    // knuckle end caps (wider epiphysis) for phalanges; single MCP cap for metacarpals
    ctx.fillStyle = withAlpha(c.light, (palm ? 0.84 : 0.94) * flick);
    const cap = wBase * (palm ? 1.0 : 1.16);
    if (!palm) {
      ctx.beginPath();
      ctx.arc(x1, y1, cap, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x2, y2, cap, 0, Math.PI * 2);
    ctx.fill();
  };

  for (const [a, b] of palmLinks) drawBone(a, b, true);
  for (const [a, b] of digitLinks) drawBone(a, b, false);

  // Glowing joints.
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    const isWrist = i === 0;
    const pulse = 0.82 + 0.18 * Math.sin(t * 4.5 + i * 0.9);
    const r = palmScale * (isWrist ? 0.07 : isTip ? 0.062 : 0.05) * pulse;
    // halo
    ctx.fillStyle = rgba(c, 0.22 * intensity);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    // joint core
    ctx.fillStyle = withAlpha(c.light, 0.95 * flick);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    // outer ring
    ctx.strokeStyle = withAlpha(c.primary, 0.85 * flick);
    ctx.lineWidth = Math.max(1, 1.1 * scalePx);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    // fingertip sparkle
    if (isTip) {
      ctx.strokeStyle = withAlpha(c.light, 0.5 + 0.3 * Math.sin(t * 6 + i));
      ctx.lineWidth = Math.max(1, scalePx);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.9 + 2 * Math.sin(t * 5 + i), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Sweep pulse traveling up the fingers.
  const sweep = (t * 0.8) % 1;
  ctx.globalCompositeOperation = 'lighter';
  for (const [a, b] of HAND_CONNECTIONS) {
    if (a === 0 && (b === 5 || b === 9 || b === 13 || b === 17)) continue;
    const k = ((a * 0.07 + sweep) % 1);
    const px = pts[a].x + (pts[b].x - pts[a].x) * k;
    const py = pts[a].y + (pts[b].y - pts[a].y) * k;
    ctx.fillStyle = withAlpha(c.light, 0.65);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.2, palmScale * 0.018), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Main draw entry
// ---------------------------------------------------------------------------

export interface ArDrawStats {
  faces: number;
  hands: number;
  handLabels: string[];
}

export function drawArOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  faceRes: ArFaceResult | null,
  handRes: ArHandResult | null,
  opts: ArOverlayOptions
): ArDrawStats {
  const c = AR_THEMES[opts.theme] || AR_THEMES.violet;
  const scalePx = Math.max(0.72, Math.min(1.55, w / 720));
  const t = opts.time;
  ctx.clearRect(0, 0, w, h);
  ctx.save();

  const faces = faceRes?.faceLandmarks || [];
  const hands = handRes?.landmarks || [];
  const handLabels: string[] = [];

  // ---- HUD background layer ----
  if (opts.hud) {
    ctx.save();
    // corner HUD brackets
    cornerBrackets(ctx, 12 * scalePx, 12 * scalePx, w - 24 * scalePx, h - 24 * scalePx, 30 * scalePx, rgba(c, 0.55), Math.max(1, 1.4 * scalePx));
    ctx.font = `600 ${Math.max(9, Math.round(10 * scalePx))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'top';
    // top-left brand
    ctx.fillStyle = rgba(c, 0.9);
    ctx.fillText('ARUUMIND // X-RAY VISION', 22 * scalePx, 24 * scalePx);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText(opts.recording ? '● REC' : 'LIVE TRACKING', 22 * scalePx, 24 * scalePx + 15 * scalePx);
    // top-right stats
    const fps = opts.fps ? `${Math.round(opts.fps)} FPS` : '';
    const statsTxt = `FACE ${faces.length} · HAND ${hands.length}${fps ? ` · ${fps}` : ''}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = rgba(c, 0.85);
    ctx.fillText(statsTxt, w - 22 * scalePx, 24 * scalePx);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText('NEURAL MESH · 21PT HANDS', w - 22 * scalePx, 24 * scalePx + 15 * scalePx);
    ctx.textAlign = 'left';
    // bottom status
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText('SCAN MODE: SKULL + X-RAY SKELETON', 22 * scalePx, h - 38 * scalePx);
    const secs = Math.floor(t);
    ctx.fillText(`T+${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`, 22 * scalePx, h - 23 * scalePx);
    if (opts.labelSuffix) {
      ctx.textAlign = 'right';
      ctx.fillStyle = rgba(c, 0.6);
      ctx.fillText(opts.labelSuffix, w - 22 * scalePx, h - 23 * scalePx);
      ctx.textAlign = 'left';
    }
    // subtle moving sweep line across the frame
    const sy = ((t * 0.16) % 1) * h;
    const sweepGrad = ctx.createLinearGradient(0, sy - 24 * scalePx, 0, sy + 24 * scalePx);
    sweepGrad.addColorStop(0, rgba(c, 0));
    sweepGrad.addColorStop(0.5, rgba(c, 0.06));
    sweepGrad.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = sweepGrad;
    ctx.fillRect(0, sy - 24 * scalePx, w, 48 * scalePx);
    // center crosshair ticks
    ctx.strokeStyle = rgba(c, 0.25);
    ctx.lineWidth = Math.max(1, scalePx);
    ctx.beginPath();
    ctx.moveTo(w / 2 - 10 * scalePx, h / 2);
    ctx.lineTo(w / 2 - 3 * scalePx, h / 2);
    ctx.moveTo(w / 2 + 3 * scalePx, h / 2);
    ctx.lineTo(w / 2 + 10 * scalePx, h / 2);
    ctx.moveTo(w / 2, h / 2 - 10 * scalePx);
    ctx.lineTo(w / 2, h / 2 - 3 * scalePx);
    ctx.moveTo(w / 2, h / 2 + 3 * scalePx);
    ctx.lineTo(w / 2, h / 2 + 10 * scalePx);
    ctx.stroke();
    ctx.restore();
  }

  // ---- faces: skull + box ----
  faces.forEach((lms, idx) => {
    const mapped = lms.map((lm) => mapPoint(w, h, lm, opts.mirror));
    const box = bboxOf(mapped, Math.max(10, dist(mapped[234] || mapped[0], mapped[454] || mapped[0]) * 0.12));
    if (opts.skull) {
      drawSkull(ctx, lms, w, h, c, opts, scalePx);
    }
    if (opts.hud) {
      drawTrackingBox(ctx, box, `FACE ${String(idx + 1).padStart(2, '0')} · ${opts.skull ? 'SKULL LOCK' : 'TRACKING'}`, c, scalePx, t + idx);
    }
  });

  // ---- hands: x-ray skeleton + box ----
  hands.forEach((lms, idx) => {
    const mapped = lms.map((lm) => mapPoint(w, h, lm, opts.mirror));
    const handed = (handRes?.handedness || handRes?.handednesses || [])[idx]?.[0];
    const rawName = handed?.categoryName || handed?.displayName || '';
    const side = /left/i.test(rawName) ? 'L' : /right/i.test(rawName) ? 'R' : String(idx + 1);
    const score = handed?.score ? ` · ${Math.round(handed.score * 100)}%` : '';
    const tag = `HAND ${side} · X-RAY${score}`;
    handLabels.push(tag);
    const box = bboxOf(mapped, Math.max(12, dist(mapped[0], mapped[9]) * 0.35));
    if (opts.hands) {
      drawHand(ctx, lms, w, h, c, opts, scalePx);
    }
    if (opts.hud) {
      drawTrackingBox(ctx, box, tag, c, scalePx, t + idx * 1.7);
    }
  });

  ctx.restore();
  return { faces: faces.length, hands: hands.length, handLabels };
}
